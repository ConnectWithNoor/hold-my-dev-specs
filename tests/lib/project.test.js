'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { loadConfig, checkConfig, projectRoot, requiredFields, withDefaults, BROWSER_BUDGET } = require('../../hooks/scripts/lib/project');
const { validConfig, makeProject } = require('../helpers');

test('projectRoot prefers CLAUDE_PROJECT_DIR, falls back to cwd, throws without either', () => {
  assert.equal(projectRoot({ cwd: '/b' }, { CLAUDE_PROJECT_DIR: '/a' }), '/a');
  assert.equal(projectRoot({ cwd: '/b' }, {}), '/b');
  assert.throws(() => projectRoot({}, {}));
});

test('no settings file → absent (plugin off)', () => {
  assert.deepEqual(loadConfig(makeProject({ config: null })), { status: 'absent' });
});

test('valid settings → ok', () => {
  const r = loadConfig(makeProject());
  assert.equal(r.status, 'ok');
  assert.equal(r.config.profile, 'standard');
});

test('the shipped template (version 2, all null) → unfinished, listing every required field', () => {
  const template = JSON.parse(fs.readFileSync(path.join(__dirname, '../../templates/hold-my-dev-specs.json'), 'utf8'));
  assert.equal(template.schemaVersion, 2);
  const r = checkConfig(template);
  assert.equal(r.status, 'unfinished');
  assert.equal(r.problems.length, requiredFields(2).length);
  assert.ok(!r.problems.includes('fixLoop.maxRounds is not set yet'), 'v2: maxRounds has a default');
});

test('one required field null → unfinished', () => {
  const r = checkConfig(validConfig({ models: { strongest: null, mid: 'sonnet' } }));
  assert.equal(r.status, 'unfinished');
  assert.deepEqual(r.problems, ['models.strongest is not set yet']);
});

test('nullable fields may stay null', () => {
  assert.equal(checkConfig(validConfig()).status, 'ok'); // fixture has commands.lint etc. null
});

test('empty lists are allowed', () => {
  assert.equal(checkConfig(validConfig({ disabledHooks: [], paths: { open: [], protected: [], tests: [] } })).status, 'ok');
});

for (const [name, override] of [
  ['unknown profile', { profile: 'loose' }],
  ['unknown disabled hook', { disabledHooks: ['approval-recorder'] }],
  ['threshold out of range', { verification: { ...validConfig().verification, passThreshold: 11 } }],
  ['maxRounds not an integer', { fixLoop: { maxRounds: 2.5 } }],
  ['open paths not a list', { paths: { open: 'specs/**', protected: [], tests: [] } }],
  ['unknown signal', { verification: { ...validConfig().verification, signals: ['telepathy'] } }],
]) {
  test(`${name} → broken`, () => assert.equal(checkConfig(validConfig(override)).status, 'broken'));
}

test('wrong schemaVersion, invalid JSON, non-object → broken', () => {
  assert.equal(checkConfig(validConfig({ schemaVersion: 3 })).status, 'broken');
  assert.equal(checkConfig(validConfig({ schemaVersion: '2' })).status, 'broken');
  assert.equal(checkConfig([]).status, 'broken');
  assert.equal(loadConfig(makeProject({ config: '{"schemaVersion": 1,' })).status, 'broken');
});

test('wrong value beats missing value: broken, not unfinished', () => {
  assert.equal(checkConfig(validConfig({ profile: 'loose', models: { strongest: null, mid: null } })).status, 'broken');
});

// ── Settings v2 ───────────────────────────────────────────────────────────
const v2 = (overrides = {}) => validConfig({ schemaVersion: 2, ...overrides });
const loaded = (config) => loadConfig(makeProject({ config })).config;

test('v2 backward compatibility: a version 1 file stays valid and gets the v2 defaults; its maxRounds is kept', () => {
  const r = loadConfig(makeProject({ config: validConfig() }));
  assert.equal(r.status, 'ok');
  assert.equal(r.config.schemaVersion, 1);
  assert.equal(r.config.fixLoop.maxRounds, 3);
  assert.equal(r.config.parallel, false);
  assert.equal(r.config.metrics, true);
  assert.deepEqual(r.config.verification.browserBudget, BROWSER_BUDGET);
  assert.equal(r.config.readiness.databaseCheck, null);
  // version 1 still requires maxRounds
  assert.equal(checkConfig(validConfig({ fixLoop: { maxRounds: null } })).status, 'unfinished');
});

test('v2 defaults when missing or null: maxRounds 2, parallel false, metrics true, budgets per lane, readiness unset', () => {
  const minimal = v2();
  delete minimal.fixLoop;
  const c = loaded(minimal);
  assert.equal(c.fixLoop.maxRounds, 2);
  assert.equal(c.parallel, false);
  assert.equal(c.metrics, true);
  assert.deepEqual(c.verification.browserBudget, {
    tiny: { minutes: 5, toolCalls: 20 }, standard: { minutes: 15, toolCalls: 60 }, 'high-risk': { minutes: 25, toolCalls: 100 },
  });
  assert.deepEqual(c.readiness, { databaseCheck: null, browserCommand: null, seedCommand: null, loginState: null, frontendTests: null });
  assert.equal(loaded(v2({ fixLoop: { maxRounds: null }, parallel: null, metrics: null })).fixLoop.maxRounds, 2);
});

test('v2 values given are kept; a browser budget may set only what differs', () => {
  const c = loaded(v2({
    fixLoop: { maxRounds: 1 }, parallel: true, metrics: false,
    verification: { ...validConfig().verification, browserBudget: { tiny: { minutes: 3 }, 'high-risk': { minutes: 40, toolCalls: 150 } } },
    readiness: {
      databaseCheck: { command: 'node scripts/which-db.js', productionPattern: 'prod|live' },
      browserCommand: '~/.local/bin/agent-browser', seedCommand: 'npm run seed', loginState: '.auth/staff.json', frontendTests: 'npm run test:web',
    },
  }));
  assert.equal(c.fixLoop.maxRounds, 1);
  assert.equal(c.parallel, true);
  assert.equal(c.metrics, false);
  assert.deepEqual(c.verification.browserBudget, {
    tiny: { minutes: 3, toolCalls: 20 }, standard: { minutes: 15, toolCalls: 60 }, 'high-risk': { minutes: 40, toolCalls: 150 },
  });
  assert.equal(c.readiness.databaseCheck.productionPattern, 'prod|live');
  assert.equal(c.readiness.loginState, '.auth/staff.json');
});

test('v2 defaults never change the file on disk', () => {
  const root = makeProject({ config: v2() });
  const file = path.join(root, '.claude/hold-my-dev-specs.json');
  const before = fs.readFileSync(file, 'utf8');
  loadConfig(root);
  assert.equal(fs.readFileSync(file, 'utf8'), before);
  const obj = v2();
  withDefaults(obj);
  assert.equal(obj.parallel, undefined);
});

for (const [name, override] of [
  ['parallel not a boolean', { parallel: 'yes' }],
  ['metrics not a boolean', { metrics: 1 }],
  ['maxRounds zero', { fixLoop: { maxRounds: 0 } }],
  ['budget for an unknown lane', { verification: { ...validConfig().verification, browserBudget: { huge: { minutes: 5 } } } }],
  ['budget minutes not positive', { verification: { ...validConfig().verification, browserBudget: { tiny: { minutes: 0 } } } }],
  ['budget toolCalls not an integer', { verification: { ...validConfig().verification, browserBudget: { tiny: { toolCalls: 2.5 } } } }],
  ['budget with an unknown key', { verification: { ...validConfig().verification, browserBudget: { tiny: { hours: 1 } } } }],
  ['databaseCheck without a pattern', { readiness: { databaseCheck: { command: 'x' } } }],
  ['databaseCheck pattern not a valid regex', { readiness: { databaseCheck: { command: 'x', productionPattern: '(' } } }],
  ['databaseCheck with an extra key', { readiness: { databaseCheck: { command: 'x', productionPattern: 'prod', password: 'p' } } }],
  ['frontendTests not a string', { readiness: { frontendTests: true } }],
  ['loginState with a line break', { readiness: { loginState: 'a\nb' } }],
]) {
  test(`v2 ${name} → broken`, () => assert.equal(checkConfig(v2(override)).status, 'broken'));
}
