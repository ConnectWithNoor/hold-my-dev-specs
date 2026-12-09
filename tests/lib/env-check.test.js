'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { runEnvCheck, redact } = require('../../hooks/scripts/lib/env-check');
const { decide } = require('../../hooks/scripts/lib/tool-call');
const { validConfig, makeProject } = require('../helpers');

const withCheck = (command, productionPattern = 'prod|live') =>
  makeProject({ config: validConfig({ schemaVersion: 2, readiness: { databaseCheck: { command, productionPattern } } }) });
const check = (root, extra = {}) => runEnvCheck({ cwd: root, env: {}, ...extra });

test('not production → exit 0, prints the command and its output', () => {
  const r = check(withCheck('echo "API database: bookings_test on localhost:5432"'));
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /^\$ echo "API database: bookings_test on localhost:5432"\nAPI database: bookings_test on localhost:5432\nenv-check: OK — no match/);
});

test('output names production → exit 1 with a clear STOP message (case-insensitive)', () => {
  const r = check(withCheck('echo "database: bookings on db.LIVE.example.com"'));
  assert.equal(r.code, 1);
  assert.match(r.out, /db\.LIVE\.example\.com/);
  assert.match(r.err, /^env-check: STOP — the output matches the production pattern \/prod\|live\/i \("LIVE"\)\. Local services point at production/);
});

test('the command fails, times out or prints nothing → exit 2, says it can\'t tell', () => {
  const failed = check(withCheck('echo "cannot connect" >&2; exit 3'));
  assert.equal(failed.code, 2);
  assert.match(failed.out, /cannot connect/);
  assert.match(failed.err, /STOP — the database check failed \(exit code 3\)/);
  const slow = check(withCheck('sleep 5'), { timeoutMs: 200 });
  assert.equal(slow.code, 2);
  assert.match(slow.err, /timed out/);
  const silent = check(withCheck('true'));
  assert.equal(silent.code, 2);
  assert.match(silent.err, /printed nothing/);
});

test('not set up → exit 3: no databaseCheck, unfinished settings, no settings', () => {
  assert.match(check(makeProject()).err, /readiness\.databaseCheck is not set up/);
  assert.equal(check(makeProject()).code, 3);
  assert.equal(check(makeProject({ config: validConfig({ profile: null }) })).code, 3);
  assert.equal(check(makeProject({ config: null })).code, 3);
});

test('runs in the project root, also when started from a sub-folder', () => {
  const root = withCheck('pwd');
  fs.mkdirSync(path.join(root, 'apps/api'), { recursive: true });
  const r = check(root, { cwd: path.join(root, 'apps/api') });
  assert.equal(r.code, 0, r.err);
  assert.ok(r.out.includes(fs.realpathSync(root)) || r.out.includes(root));
});

test('passwords in the printed output are hidden; the match still uses the real output', () => {
  assert.equal(redact('postgres://app:s3cret@localhost:5432/test'), 'postgres://app:***@localhost:5432/test');
  assert.equal(redact('PASSWORD=hunter2 token: abc api_key="x y"'), 'PASSWORD=*** token: *** api_key=***');
  const r = check(withCheck('echo "DATABASE_URL=postgres://app:s3cret@localhost/bookings_test"'));
  assert.equal(r.code, 0);
  assert.doesNotMatch(r.out, /s3cret/);
});

test('the real script: exit code and messages as a command', () => {
  const root = withCheck('echo "db: prod-main"');
  const r = spawnSync(process.execPath, [path.join(__dirname, '../../scripts/env-check.js')], { cwd: root, encoding: 'utf8', env: { ...process.env, CLAUDE_PROJECT_DIR: '' } });
  assert.equal(r.status, 1);
  assert.match(r.stdout, /db: prod-main/);
  assert.match(r.stderr, /STOP/);
});

test('the hooks let helpers and the master run it without a prompt', () => {
  const root = withCheck('echo test');
  for (const who of [undefined, 'hold-my-dev-specs:verifier', 'hold-my-dev-specs:implementer']) {
    const input = { hook_event_name: 'PreToolUse', cwd: root, tool_name: 'Bash', tool_input: { command: 'node "/home/u/.claude/plugins/cache/x/hold-my-dev-specs/0.2.0/scripts/env-check.js"' } };
    if (who) input.agent_type = who;
    assert.equal(decide(input, { CLAUDE_PROJECT_DIR: root }), undefined, who || 'master');
  }
});
