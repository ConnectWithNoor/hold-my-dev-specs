'use strict';
// The ledger script (scripts/ledger.js): small, safe changes to the active feature's ledger, so the
// master never edits anchors by hand or reads the clock. Rules: guides/ledger.md.
//   log "<text>"                       appends "- <UTC time> — <text>" to the log
//   set <field>=<value> …              stage, awaiting, active_task, lane (never approval values)
//   task <id> status=<value> [round=<n>] [report=<path>]   adds or updates the task's row + a log line
//   metrics <task> runs=<n> minutes=<n> tokens=<n> prompts=<n>
//   start                              records files already changed (git status) as preexisting_changes
// Approval values are written only by the approval hook from the user's own message: this script
// refuses them, and keeps whatever the file holds at the moment it writes.
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { loadConfig, SPECS_DIR } = require('./project');
const { loadActiveLedger, setHeaderValues, parseHeader, KEYS } = require('./ledger');
const { findProjectRoot } = require('./cli-root');

const SETTABLE = ['stage', 'awaiting', 'active_task', 'lane'];
const METRICS = ['runs', 'minutes', 'tokens', 'prompts'];
const STATUSES = ['todo', 'in-progress', 'verifying', 'fixing', 'verified', 'failed', 'blocked'];
const USAGE = [
  'usage: node "${CLAUDE_PLUGIN_ROOT}/scripts/ledger.js" <command>',
  '  log "<text>"                                     add a log line with the current UTC time',
  '  set <field>=<value> [...]                        fields: stage, awaiting, active_task, lane',
  '  task <id> status=<value> [round=<n>] [report=<path>]  add or update a row of the task table',
  '  metrics <task> runs=<n> minutes=<n> tokens=<n> prompts=<n>',
  '  start                                            record files already changed before the feature',
].join('\n');

class Refused extends Error {}
const utcStamp = (d) => d.toISOString().replace(/\.\d{3}Z$/, 'Z');
const oneLine = (s) => s.replace(/\s*[\r\n]+\s*/g, ' ').trim();

// Writes the new text only if the file still holds what was read (the approval hook may have written
// in between: then the change is made again on the new text, so an approval or a revoke is never undone).
function update(ledger, change) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const current = attempt === 0 ? ledger.text : fs.readFileSync(ledger.file, 'utf8');
    const next = change(current);
    const tmp = path.join(path.dirname(ledger.file), `.${path.basename(ledger.file)}.${process.pid}.tmp`);
    fs.writeFileSync(tmp, next);
    if (fs.readFileSync(ledger.file, 'utf8') !== current) { fs.unlinkSync(tmp); continue; }
    fs.renameSync(tmp, ledger.file);
    return;
  }
  throw new Refused('the ledger kept changing while writing; try again');
}

const appendLine = (line) => (text) => `${text}${text.endsWith('\n') ? '' : '\n'}${line}\n`;

function cmdLog(args, ledger, now) {
  const text = oneLine(args.join(' '));
  if (!text) throw new Refused('log needs a text: log "<what happened>"');
  update(ledger, appendLine(`- ${utcStamp(now)} — ${text}`));
  return `logged in ${ledger.rel}`;
}

function cmdSet(args, ledger) {
  if (!args.length) throw new Refused('set needs <field>=<value>');
  const changes = {};
  for (const a of args) {
    const m = a.match(/^([a-z_]+)=(.+)$/);
    if (!m) throw new Refused(`not <field>=<value>: ${a}`);
    const [, key, value] = m;
    if (key === 'spec_approved' || key === 'plan_approved') {
      throw new Refused(`${key} is set only by the approval hook, from the user's own message ("yes" / "approve", or "revoke")`);
    }
    if (!SETTABLE.includes(key)) throw new Refused(`${key} can't be set here; fields: ${SETTABLE.join(', ')}`);
    if (!KEYS[key](value)) throw new Refused(`invalid value for ${key}: ${value} (format: guides/ledger.md)`);
    changes[key] = value;
  }
  update(ledger, (text) => {
    const h = parseHeader(text);
    if (!h.ok) throw new Refused(`${ledger.rel}: ${h.reason}`);
    if (h.header.stage === 'done' && changes.stage && changes.stage !== 'done') {
      throw new Refused(`${ledger.rel}: a finished feature stays done. Start a new feature for new work.`);
    }
    return setHeaderValues(text, changes);
  });
  return `set ${Object.entries(changes).map(([k, v]) => `${k}: ${v}`).join(', ')} in ${ledger.rel}`;
}

function cmdMetrics(args, ledger, now, config) {
  const [task, ...pairs] = args;
  if (!task || !/^T\d{2,}$/.test(task)) throw new Refused('metrics needs a task id first, e.g. metrics T01 runs=3 minutes=12 tokens=250000 prompts=0');
  const values = {};
  for (const p of pairs) {
    const m = p.match(/^([a-z]+)=(\d+(?:\.\d+)?)$/);
    if (!m || !METRICS.includes(m[1])) throw new Refused(`not one of ${METRICS.map((k) => `${k}=<n>`).join(' ')}: ${p}`);
    values[m[1]] = m[2];
  }
  const missing = METRICS.filter((k) => !(k in values));
  if (missing.length) throw new Refused(`metrics is missing: ${missing.join(', ')}`);
  if (config.metrics === false) return 'metrics are switched off in the project settings — nothing recorded';
  update(ledger, appendLine(`- ${utcStamp(now)} — metrics ${task}: ${METRICS.map((k) => `${k}=${values[k]}`).join(' ')}`));
  return `metrics for ${task} logged in ${ledger.rel}`;
}

// The task table under "## Tasks": | Task | Status | Round | Report |. A task's row is updated in place
// (round and report keep their old values unless given) or added at the end of the table; the event also
// gets a log line, so one command records it.
const TABLE_HEAD = ['| Task | Status | Round | Report |', '|---|---|---|---|'];

function parseTaskArgs(args) {
  const [task, ...pairs] = args;
  if (!task || !/^T\d{2,}$/.test(task)) throw new Refused('task needs a task id first, e.g. task T01 status=verifying round=1 report=reports/T01-impl.md');
  const values = {};
  for (const p of pairs) {
    const m = p.match(/^(status|round|report)=(.+)$/);
    if (!m) throw new Refused(`not status=<value>, round=<n> or report=<path>: ${p}`);
    values[m[1]] = m[2];
  }
  if (!values.status) throw new Refused(`task needs status=<value> (${STATUSES.join(' · ')})`);
  if (!STATUSES.includes(values.status)) throw new Refused(`invalid status: ${values.status} (${STATUSES.join(' · ')})`);
  if (values.round !== undefined && !/^\d+$/.test(values.round)) throw new Refused(`round must be a whole number: ${values.round}`);
  if (values.report !== undefined && !/^[A-Za-z0-9._/-]+$/.test(values.report)) {
    throw new Refused(`report must be a plain path such as reports/T01-verify-1.md: ${values.report}`);
  }
  return { task, ...values };
}

function setTaskRow(text, { task, status, round, report }, rel) {
  const lines = text.split('\n');
  const start = lines.findIndex((l) => /^## Tasks\s*$/.test(l));
  if (start === -1) throw new Refused(`${rel} has no "## Tasks" section (template: templates/ledger.md)`);
  let end = lines.findIndex((l, i) => i > start && /^## /.test(l));
  if (end === -1) end = lines.length;
  const isRow = (l) => l.split('|')[1] !== undefined && l.split('|')[1].trim() === task;
  const rowAt = lines.findIndex((l, i) => i > start && i < end && l.startsWith('|') && isRow(l));
  const old = rowAt === -1 ? [] : lines[rowAt].split('|').slice(1, -1).map((c) => c.trim());
  const row = `| ${task} | ${status} | ${round !== undefined ? round : old[2] || '0'} | ${report || old[3] || '—'} |`;
  if (rowAt !== -1) {
    lines[rowAt] = row;
  } else {
    let last = -1;
    for (let i = start + 1; i < end; i++) if (lines[i].startsWith('|')) last = i;
    if (last !== -1) lines.splice(last + 1, 0, row);
    else lines.splice(start + 1, 0, ...TABLE_HEAD, row);
  }
  return lines.join('\n');
}

function cmdTask(args, ledger, now) {
  const t = parseTaskArgs(args);
  const note = [t.status, t.round !== undefined ? `round ${t.round}` : null, t.report || null].filter(Boolean).join(', ');
  update(ledger, (text) => {
    const h = parseHeader(text);
    if (!h.ok) throw new Refused(`${ledger.rel}: ${h.reason}`);
    if (h.header.stage === 'done') throw new Refused(`${ledger.rel}: a finished feature stays done. Start a new feature for new work.`);
    return appendLine(`- ${utcStamp(now)} — ${t.task}: ${note}`)(setTaskRow(text, t, ledger.rel));
  });
  return `${t.task}: ${note} (in ${ledger.rel})`;
}

// Files changed in the working tree (not this feature's own folder or specs/ACTIVE), from git.
function changedFiles(root, feature) {
  const r = spawnSync('git', ['status', '--porcelain=v1', '-z', '--untracked-files=all'], { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (r.error || r.status !== 0) throw new Refused(`git status failed here: ${oneLine((r.stderr || (r.error && r.error.message) || '').toString()) || 'not a git repository?'}`);
  const own = `${SPECS_DIR}/${feature}/`;
  const files = [];
  const fields = r.stdout.split('\0').filter(Boolean);
  for (let i = 0; i < fields.length; i++) {
    const code = fields[i].slice(0, 2);
    const name = fields[i].slice(3);
    if (code[0] === 'R' || code[0] === 'C') i++; // the old name follows; the new name is what is there now
    if (name.startsWith(own) || name === `${SPECS_DIR}/ACTIVE` || name === `${SPECS_DIR}/`) continue;
    files.push(name.replace(/\/$/, ''));
  }
  return [...new Set(files)].sort();
}

function cmdStart(args, ledger, now, config, root) {
  if (args.length) throw new Refused('start takes no arguments');
  const files = changedFiles(root, ledger.feature);
  if (files.some((f) => f.includes(', ') || /[\r\n]/.test(f))) throw new Refused('a changed file name contains ", " or a line break; record it in the log by hand');
  const value = files.length ? files.join(', ') : 'none';
  update(ledger, (text) => appendLine(`- ${utcStamp(now)} — feature started; files already changed: ${files.length}`)(setHeaderValues(text, { preexisting_changes: value })));
  return `preexisting_changes: ${value} (in ${ledger.rel})`;
}

const COMMANDS = { log: cmdLog, set: cmdSet, task: cmdTask, metrics: cmdMetrics, start: cmdStart };

// → { code, out, err } (the CLI prints them); never throws.
function runLedgerCli(argv, { cwd = process.cwd(), env = process.env, now = new Date() } = {}) {
  const [command, ...args] = argv;
  if (!command || command === '--help' || command === '-h') return { code: command ? 0 : 1, out: command ? USAGE : '', err: command ? '' : USAGE };
  if (!COMMANDS[command]) return { code: 1, out: '', err: `unknown command: ${command}\n${USAGE}` };
  try {
    const root = findProjectRoot(cwd, env);
    if (!root) throw new Refused('no project settings (.claude/hold-my-dev-specs.json) in this folder or above it');
    const cfg = loadConfig(root);
    if (cfg.status !== 'ok') throw new Refused(`project settings are ${cfg.status}: ${(cfg.problems || []).join('; ')}`);
    const ledger = loadActiveLedger(root);
    if (ledger.status === 'none') throw new Refused('no active feature (specs/ACTIVE is empty or missing)');
    if (ledger.status === 'broken') throw new Refused(ledger.reason);
    return { code: 0, out: COMMANDS[command](args, ledger, now, cfg.config, root), err: '' };
  } catch (e) {
    return { code: 1, out: '', err: `ledger: ${e instanceof Refused ? 'refused' : 'error'} — ${e.message}` };
  }
}

module.exports = { SETTABLE, METRICS, STATUSES, USAGE, runLedgerCli };
