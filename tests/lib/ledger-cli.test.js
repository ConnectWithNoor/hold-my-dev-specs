'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { runLedgerCli } = require('../../hooks/scripts/lib/ledger-cli');
const { parseHeader } = require('../../hooks/scripts/lib/ledger');
const { decide } = require('../../hooks/scripts/lib/tool-call');
const { validConfig, ledgerText, makeProject } = require('../helpers');

const NOW = new Date('2026-12-09T10:11:12.345Z');
const T0 = '2026-11-18T18:00:00Z';
const SCRIPT = path.join(__dirname, '../../scripts/ledger.js');
const run = (root, ...argv) => runLedgerCli(argv, { cwd: root, env: {}, now: NOW });
const ledgerOf = (root) => fs.readFileSync(path.join(root, 'specs/001-login/ledger.md'), 'utf8');
const headerOf = (root) => parseHeader(ledgerOf(root)).header;
const git = (root, ...args) => spawnSync('git', args, { cwd: root, encoding: 'utf8' });

test('log: appends "- <UTC time> — <text>" with the clock read by the script', () => {
  const root = makeProject();
  const r = run(root, 'log', 'T01 verifier started');
  assert.equal(r.code, 0, r.err);
  assert.match(ledgerOf(root), /- 2026-11-18T19:00:00Z — created\n- 2026-12-09T10:11:12Z — T01 verifier started\n$/);
  run(root, 'log', 'two', 'words\nand a line break');
  assert.match(ledgerOf(root), /- 2026-12-09T10:11:12Z — two words and a line break\n$/);
  assert.equal(run(root, 'log', '  ').code, 1);
});

test('log: a ledger without a final line break still gets a clean new line', () => {
  const root = makeProject({ ledger: ledgerText().replace(/\n$/, '') });
  run(root, 'log', 'x');
  assert.match(ledgerOf(root), /created\n- 2026-12-09T10:11:12Z — x\n$/);
});

test('set: stage, awaiting, active_task, lane — validated, body kept', () => {
  const root = makeProject();
  const r = run(root, 'set', 'stage=build', 'awaiting=both', 'active_task=T02', 'lane=standard');
  assert.equal(r.code, 0, r.err);
  const h = headerOf(root);
  assert.deepEqual([h.stage, h.awaiting, h.active_task, h.lane], ['build', 'both', 'T02', 'standard']);
  assert.match(ledgerOf(root), /## Log\n- 2026-11-18T19:00:00Z — created\n$/);
  for (const bad of ['stage=dreaming', 'lane=huge', 'active_task=task3', 'awaiting=all', 'nonsense']) {
    assert.equal(run(root, 'set', bad).code, 1, bad);
  }
  assert.equal(headerOf(root).stage, 'build');
});

test('set refuses approval values and other fields — the AI can never approve through the script', () => {
  const root = makeProject({ ledger: ledgerText({ awaiting: 'both' }) });
  const before = ledgerOf(root);
  for (const a of [`spec_approved=${T0}`, `plan_approved=${T0}`, 'spec_approved=no', 'feature=002-x', 'preexisting_changes=none']) {
    const r = run(root, 'set', 'stage=build', a);
    assert.equal(r.code, 1, a);
    assert.match(r.err, /^ledger: refused/, a);
  }
  assert.match(run(root, 'set', `plan_approved=${T0}`).err, /set only by the approval hook/);
  assert.equal(ledgerOf(root), before, 'nothing written, also not the valid part');
});

test('set keeps the approval values the file holds when it writes (a revoke in between is never undone)', () => {
  const root = makeProject({ ledger: ledgerText({ spec_approved: T0, plan_approved: T0, stage: 'build' }) });
  run(root, 'set', 'active_task=T03');
  assert.equal(headerOf(root).spec_approved, T0);
  const revoked = makeProject({ ledger: ledgerText({ stage: 'build' }) });
  run(revoked, 'set', 'stage=build');
  assert.equal(headerOf(revoked).plan_approved, 'no');
});

test('set: a done feature stays done', () => {
  const root = makeProject({ ledger: ledgerText({ stage: 'done' }) });
  assert.match(run(root, 'set', 'stage=build').err, /stays done/);
  assert.equal(run(root, 'log', 'retro offered').code, 0);
});

test('metrics: one line per task with all four numbers; off in the settings → nothing recorded', () => {
  const root = makeProject();
  const r = run(root, 'metrics', 'T01', 'runs=5', 'minutes=21', 'tokens=370000', 'prompts=0');
  assert.equal(r.code, 0, r.err);
  assert.match(ledgerOf(root), /- 2026-12-09T10:11:12Z — metrics T01: runs=5 minutes=21 tokens=370000 prompts=0\n$/);
  assert.match(run(root, 'metrics', 'T01', 'runs=5').err, /missing: minutes, tokens, prompts/);
  assert.equal(run(root, 'metrics', 'all', 'runs=1', 'minutes=1', 'tokens=1', 'prompts=1').code, 1);
  assert.equal(run(root, 'metrics', 'T01', 'runs=x', 'minutes=1', 'tokens=1', 'prompts=1').code, 1);
  const off = makeProject({ config: validConfig({ schemaVersion: 2, metrics: false }) });
  const before = ledgerOf(off);
  assert.match(run(off, 'metrics', 'T01', 'runs=1', 'minutes=1', 'tokens=1', 'prompts=1').out, /switched off/);
  assert.equal(ledgerOf(off), before);
});

test('task: adds a row (table created if missing), then updates it in place, with a log line each time', () => {
  const root = makeProject({ ledger: ledgerText({ stage: 'build' }) });
  let r = run(root, 'task', 'T01', 'status=in-progress');
  assert.equal(r.code, 0, r.err);
  assert.match(ledgerOf(root), /## Tasks\n\| Task \| Status \| Round \| Report \|\n\|---\|---\|---\|---\|\n\| T01 \| in-progress \| 0 \| — \|\n\n## Log/);
  assert.match(ledgerOf(root), /- 2026-12-09T10:11:12Z — T01: in-progress\n$/);
  run(root, 'task', 'T02', 'status=todo');
  r = run(root, 'task', 'T01', 'status=verifying', 'round=1', 'report=reports/T01-impl.md');
  assert.equal(r.code, 0, r.err);
  run(root, 'task', 'T01', 'status=verified');
  const text = ledgerOf(root);
  assert.match(text, /\| T01 \| verified \| 1 \| reports\/T01-impl\.md \|\n\| T02 \| todo \| 0 \| — \|\n/);
  assert.equal(text.match(/^\| T01 /gm).length, 1);
  assert.match(text, /— T01: verifying, round 1, reports\/T01-impl\.md\n- 2026-12-09T10:11:12Z — T01: verified\n$/);
});

test('task: the workflow-state note reads the row the script wrote', () => {
  const { stateNote } = require('../../hooks/scripts/lib/workflow-state');
  const root = makeProject({ ledger: ledgerText({ stage: 'build', active_task: 'T01', spec_approved: T0, plan_approved: T0 }) });
  run(root, 'task', 'T01', 'status=fixing', 'round=2');
  const note = stateNote({ cwd: root, prompt: 'hi' }, { CLAUDE_PROJECT_DIR: root });
  assert.match(note, /task T01 · fixing · round 2/);
});

test('task: refuses a bad id, status, round or report, a missing Tasks section and a done feature', () => {
  const root = makeProject({ ledger: ledgerText({ stage: 'build' }) });
  const before = ledgerOf(root);
  for (const args of [['task'], ['task', 'all', 'status=todo'], ['task', 'T01'], ['task', 'T01', 'status=great'],
    ['task', 'T01', 'status=todo', 'round=x'], ['task', 'T01', 'status=todo', 'report=a|b'], ['task', 'T01', 'status=todo', 'owner=me']]) {
    assert.equal(run(root, ...args).code, 1, args.join(' '));
  }
  assert.equal(ledgerOf(root), before);
  const noTable = makeProject({ ledger: ledgerText().replace('## Tasks\n\n', '') });
  assert.match(run(noTable, 'task', 'T01', 'status=todo').err, /no "## Tasks" section/);
  const done = makeProject({ ledger: ledgerText({ stage: 'done' }) });
  assert.match(run(done, 'task', 'T01', 'status=todo').err, /stays done/);
});

test('start: files already changed are recorded as preexisting_changes; the feature\'s own files are not', () => {
  const root = makeProject();
  if (git(root, 'init', '-q').status !== 0) return;
  git(root, '-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-q', '--allow-empty', '-m', 'init');
  fs.mkdirSync(path.join(root, 'src'));
  fs.writeFileSync(path.join(root, 'src/old.js'), 'x');
  const r = run(root, 'start');
  assert.equal(r.code, 0, r.err);
  const h = headerOf(root);
  assert.equal(h.preexisting_changes, '.claude/hold-my-dev-specs.json, src/old.js');
  assert.match(ledgerOf(root), /- 2026-12-09T10:11:12Z — feature started; files already changed: 2\n$/);
  // clean tree → none; running again replaces the value
  git(root, 'add', '-A');
  git(root, '-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-q', '-m', 'x');
  run(root, 'start');
  assert.equal(headerOf(root).preexisting_changes, 'none');
  assert.equal(ledgerOf(root).match(/^preexisting_changes:/gm).length, 1);
});

test('start outside a git repository → refused, ledger unchanged', () => {
  const root = makeProject();
  const before = ledgerOf(root);
  const r = run(root, 'start');
  assert.equal(r.code, 1);
  assert.match(r.err, /git status failed/);
  assert.equal(ledgerOf(root), before);
});

test('no settings, broken settings, no active feature, broken ledger → refused with the reason', () => {
  assert.match(run(makeProject({ config: null }), 'log', 'x').err, /no project settings/);
  assert.match(run(makeProject({ config: validConfig({ profile: null }) }), 'log', 'x').err, /settings are unfinished/);
  assert.match(run(makeProject({ active: null }), 'log', 'x').err, /no active feature/);
  assert.match(run(makeProject({ ledger: '# broken' }), 'log', 'x').err, /no header block/);
  assert.match(run(makeProject(), 'bogus').err, /unknown command/);
  assert.equal(run(makeProject()).code, 1);
});

test('finds the project from a sub-folder (Bash commands get no CLAUDE_PROJECT_DIR)', () => {
  const root = makeProject();
  fs.mkdirSync(path.join(root, 'src/deep'), { recursive: true });
  assert.equal(runLedgerCli(['log', 'from below'], { cwd: path.join(root, 'src/deep'), env: {}, now: NOW }).code, 0);
  assert.match(ledgerOf(root), /from below\n$/);
});

test('the real script runs as a command and exits non-zero on a refusal', () => {
  const root = makeProject();
  const ok = spawnSync(process.execPath, [SCRIPT, 'log', 'via script'], { cwd: root, encoding: 'utf8', env: { ...process.env, CLAUDE_PROJECT_DIR: '' } });
  assert.equal(ok.status, 0, ok.stderr);
  assert.match(ok.stdout, /logged in specs\/001-login\/ledger\.md/);
  const no = spawnSync(process.execPath, [SCRIPT, 'set', `spec_approved=${T0}`], { cwd: root, encoding: 'utf8', env: { ...process.env, CLAUDE_PROJECT_DIR: '' } });
  assert.equal(no.status, 1);
  assert.match(no.stderr, /approval hook/);
});

test('the hooks let the master run the script (no deny, no prompt), also from the plugin cache under ~/.claude', () => {
  const root = makeProject({ ledger: ledgerText({ stage: 'build' }) });
  for (const plugin of ['/home/u/.claude/plugins/cache/connectwithnoor/hold-my-dev-specs/0.2.0', path.join(__dirname, '../..')]) {
    for (const cmd of [`node "${plugin}/scripts/ledger.js" log "T01 verified"`, `node "${plugin}/scripts/ledger.js" set stage=validate active_task=none`,
      `node "${plugin}/scripts/ledger.js" task T01 status=verified round=1 report=reports/T01-verify-1.md`, `node "${plugin}/scripts/ledger.js" metrics T01 runs=3 minutes=9 tokens=120000 prompts=0`, `node "${plugin}/scripts/ledger.js" start`]) {
      const out = decide({ hook_event_name: 'PreToolUse', cwd: root, tool_name: 'Bash', tool_input: { command: cmd } }, { CLAUDE_PROJECT_DIR: root });
      assert.equal(out, undefined, cmd);
    }
  }
});

test('other ways to write the ledger approvals stay blocked (Edit, Write, shell)', () => {
  const root = makeProject({ ledger: ledgerText({ awaiting: 'both' }) });
  const file = path.join(root, 'specs/001-login/ledger.md');
  const call = (tool, ti) => decide({ hook_event_name: 'PreToolUse', cwd: root, tool_name: tool, tool_input: ti }, { CLAUDE_PROJECT_DIR: root });
  const isDeny = (o) => o && o.hookSpecificOutput.permissionDecision === 'deny';
  assert.ok(isDeny(call('Edit', { file_path: file, old_string: 'spec_approved: no', new_string: `spec_approved: ${T0}` })));
  assert.ok(isDeny(call('Write', { file_path: file, content: ledgerText({ spec_approved: T0, plan_approved: T0 }) })));
  assert.ok(isDeny(call('Bash', { command: `sed -i 's/plan_approved: no/plan_approved: ${T0}/' specs/001-login/ledger.md` })));
  assert.ok(isDeny(call('Bash', { command: 'echo "spec_approved: x" >> specs/001-login/ledger.md' })));
  assert.ok(isDeny(call('Edit', { file_path: file, old_string: 'plan_approved: no', new_string: `plan_approved: ${T0}` })));
});
