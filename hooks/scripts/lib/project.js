'use strict';
// Finds the project and loads its settings file (.claude/hold-my-dev-specs.json).
// Field rules: guides/project-config.md.
const fs = require('fs');
const path = require('path');

const CONFIG_REL = '.claude/hold-my-dev-specs.json';
const SPECS_DIR = 'specs';

const PROFILES = ['minimal', 'standard', 'strict'];
const DISABLEABLE = ['plan-gate', 'verifier-integrity', 'safety', 'context-manifest', 'workflow-state', 'stop-checks'];
const SIGNALS = ['browser', 'screenshot', 'logs', 'code-only'];
const LENSES = ['silent-failure', 'security'];

const isString = (v) => typeof v === 'string' && v.length > 0;
const isStringArray = (v) => Array.isArray(v) && v.every(isString);
const subsetOf = (allowed) => (v) => Array.isArray(v) && v.every((x) => allowed.includes(x));
const oneOf = (allowed) => (v) => allowed.includes(v);
const isPositiveInt = (v) => Number.isInteger(v) && v > 0;

// [field path, check, may stay null by design]
const FIELDS = [
  ['profile', oneOf(PROFILES), false],
  ['disabledHooks', subsetOf(DISABLEABLE), false],
  ['models.strongest', isString, false],
  ['models.mid', isString, false],
  ['paths.open', isStringArray, false],
  ['paths.protected', isStringArray, false],
  ['paths.tests', isStringArray, false],
  ['commands.test', isString, true],
  ['commands.lint', isString, true],
  ['commands.format', isString, true],
  ['commands.typecheck', isString, true],
  ['verification.signals', subsetOf(SIGNALS), false],
  ['verification.tools', isStringArray, true],
  ['verification.passThreshold', (v) => typeof v === 'number' && v >= 1 && v <= 10, false],
  ['verification.lenses', subsetOf(LENSES), false],
  ['verification.highRiskAreas', isStringArray, true],
  ['fixLoop.maxRounds', isPositiveInt, false],
  ['contextManifest.maxFileBytes', isPositiveInt, false],
  ['contextManifest.maxTotalBytes', isPositiveInt, false],
  ['workflowState.skipKeyword', isString, false],
  ['ship.manualReview', oneOf(['local', 'staging']), false],
  ['ship.deploy', isString, true],
  ['ship.monitor', isString, true],
  ['git.mainBranch', isString, false],
  ['git.merge', oneOf(['local', 'pr']), false],
];

// Settings v2 (schemaVersion 2): optional keys. Missing or null → the default; a value of the wrong
// shape → broken. Also accepted in version 1 files, which stay valid as they are.
const LANE_NAMES = ['tiny', 'standard', 'high-risk'];
const BROWSER_BUDGET = {
  tiny: { minutes: 5, toolCalls: 20 },
  standard: { minutes: 15, toolCalls: 60 },
  'high-risk': { minutes: 25, toolCalls: 100 },
};
const isBool = (v) => typeof v === 'boolean';
const isPositive = (v) => typeof v === 'number' && Number.isFinite(v) && v > 0;
const isPlainObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const isRegex = (v) => { if (!isString(v)) return false; try { new RegExp(v, 'i'); return true; } catch { return false; } };
const isBudget = (v) => isPlainObject(v) && Object.entries(v).every(([lane, b]) =>
  LANE_NAMES.includes(lane) && isPlainObject(b) && Object.keys(b).every((k) => ['minutes', 'toolCalls'].includes(k))
  && (b.minutes === undefined || isPositive(b.minutes)) && (b.toolCalls === undefined || isPositiveInt(b.toolCalls)));
const isDatabaseCheck = (v) => isPlainObject(v) && isString(v.command) && isRegex(v.productionPattern)
  && Object.keys(v).every((k) => ['command', 'productionPattern'].includes(k));
// A path to a login state file the user saved once (e.g. a browser storage-state JSON), never a password.
const isLoginState = (v) => isString(v) && !/[\r\n]/.test(v);

// [field path, check, default]
const OPTIONAL_FIELDS = [
  ['fixLoop.maxRounds', isPositiveInt, 2], // required in version 1
  ['parallel', isBool, false],
  ['verification.browserBudget', isBudget, BROWSER_BUDGET],
  ['metrics', isBool, true],
  ['readiness.databaseCheck', isDatabaseCheck, null],
  ['readiness.browserCommand', isString, null],
  ['readiness.seedCommand', isString, null],
  ['readiness.loginState', isLoginState, null],
  ['readiness.frontendTests', isString, null],
];
const SCHEMA_VERSIONS = [1, 2];

// Required fields of a settings version (in version 2, fixLoop.maxRounds has a default).
const requiredFields = (version) => FIELDS.filter(([field, , nullable]) =>
  !nullable && !(version === 2 && field === 'fixLoop.maxRounds'));

function get(obj, dotted) {
  return dotted.split('.').reduce((o, k) => (o && typeof o === 'object' ? o[k] : undefined), obj);
}

function projectRoot(input, env) {
  const root = (env && env.CLAUDE_PROJECT_DIR) || (input && input.cwd);
  if (!isString(root)) throw new Error('cannot tell the project folder (no CLAUDE_PROJECT_DIR or cwd)');
  return root;
}

// Checks a parsed settings object. Returns { status: 'ok' | 'unfinished' | 'broken', problems }.
function checkConfig(config) {
  if (!config || typeof config !== 'object' || Array.isArray(config)) {
    return { status: 'broken', problems: ['settings are not a JSON object'] };
  }
  if (!SCHEMA_VERSIONS.includes(config.schemaVersion)) return { status: 'broken', problems: ['schemaVersion must be 1 or 2'] };
  const required = requiredFields(config.schemaVersion).map(([field]) => field);
  const missing = [];
  const wrong = [];
  for (const [field, check] of [...FIELDS, ...OPTIONAL_FIELDS]) {
    const value = get(config, field);
    if (value === null || value === undefined) {
      if (required.includes(field) && !missing.includes(field)) missing.push(field);
    } else if (!check(value) && !wrong.includes(field)) {
      wrong.push(field);
    }
  }
  if (wrong.length) return { status: 'broken', problems: wrong.map((f) => `${f} has an invalid value`) };
  if (missing.length) return { status: 'unfinished', problems: missing.map((f) => `${f} is not set yet`) };
  return { status: 'ok', problems: [] };
}

function set(obj, dotted, value) {
  const keys = dotted.split('.');
  let o = obj;
  for (const k of keys.slice(0, -1)) {
    if (!isPlainObject(o[k])) o[k] = {};
    o = o[k];
  }
  o[keys[keys.length - 1]] = value;
}

// A checked settings object with every optional v2 key filled in (a copy; the file is not changed).
// The browser budget is merged per lane and per value, so a file may set only what differs.
function withDefaults(config) {
  const out = JSON.parse(JSON.stringify(config));
  for (const [field, , fallback] of OPTIONAL_FIELDS) {
    const value = get(out, field);
    if (field === 'verification.browserBudget') {
      const given = isPlainObject(value) ? value : {};
      set(out, field, Object.fromEntries(LANE_NAMES.map((lane) => [lane, { ...BROWSER_BUDGET[lane], ...(given[lane] || {}) }])));
    } else if (value === null || value === undefined) {
      set(out, field, fallback);
    }
  }
  return out;
}

// { status: 'absent' } — plugin is off for this project.
// { status: 'ok', config } (defaults applied) · { status: 'unfinished' | 'broken', problems }
function loadConfig(root) {
  const file = path.join(root, CONFIG_REL);
  let text;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch (err) {
    if (err.code === 'ENOENT') return { status: 'absent' };
    return { status: 'broken', problems: [`cannot read ${CONFIG_REL}: ${err.code || err.message}`] };
  }
  let config;
  try { config = JSON.parse(text); } catch { return { status: 'broken', problems: [`${CONFIG_REL} is not valid JSON`] }; }
  const result = checkConfig(config);
  return result.status === 'ok' ? { status: 'ok', config: withDefaults(config) } : result;
}

// Paths that stay editable even when the settings or the ledger are broken or unfinished,
// so the user can always repair them. (Hooks still apply their other rules, e.g. approval values.)
const REPAIR_PATHS = [`${SPECS_DIR}/**`, CONFIG_REL];

module.exports = {
  CONFIG_REL, SPECS_DIR, REPAIR_PATHS, PROFILES, DISABLEABLE, FIELDS, OPTIONAL_FIELDS, BROWSER_BUDGET, SCHEMA_VERSIONS,
  requiredFields, projectRoot, checkConfig, withDefaults, loadConfig,
};
