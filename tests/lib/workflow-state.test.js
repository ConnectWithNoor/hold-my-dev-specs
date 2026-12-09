'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { stateNote } = require('../../hooks/scripts/lib/workflow-state');
const { onPrompt } = require('../../hooks/scripts/lib/prompt');
const { validConfig, ledgerText, makeProject } = require('../helpers');

const T = '2026-11-18T19:20:00Z';
const note = (root, prompt = 'hello') => stateNote({ cwd: root, prompt }, { CLAUDE_PROJECT_DIR: root });

test('2–3 lines: feature + stage + approvals, active task with status, next step', () => {
  const ledger = ledgerText({ stage: 'build', spec_approved: T, plan_approved: T, active_task: 'T02' })
    .replace('## Tasks\n', '## Tasks\n| Task | Status | Round | Report |\n|---|---|---|---|\n| T01 | verified | 1 | r |\n| T02 | fixing | 2 | r |\n');
  const out = note(makeProject({ ledger }));
  assert.equal(out, [
    '<workflow-state>',
    'feature 001-login (high-risk lane; ledger says full) · stage build · spec ✓ plan ✓',
    'task T02 · fixing · round 2',
    'next: dispatch and monitor the next task; verify each one',
    '</workflow-state>',
  ].join('\n'));
});

test('waiting for an approval → says so, and not to build', () => {
  assert.match(note(makeProject({ ledger: ledgerText({ awaiting: 'plan', spec_approved: T, stage: 'plan' }) })), /waiting for the user's approval \(a reply starting with "yes", "ok" or "approve"; extra words are notes\) — don't build until then/);
});

test('approvals missing while building (after revoke) → stop and go back to spec review', () => {
  assert.match(note(makeProject({ ledger: ledgerText({ stage: 'build' }) })), /stop dispatching, report finished tasks, go back to spec review/);
});

// ── v0.2: lane shown, next step follows the real state ───────────────────
const nextOf = (values, docs) => note(makeProject({ ledger: ledgerText(values), docs })).match(/next: (.*)/)[1];

test('v0.2 the lane is shown; old values with the lane they behave like', () => {
  assert.match(note(makeProject({ ledger: ledgerText({ lane: 'tiny' }) })), /feature 001-login \(tiny lane\) · stage spec/);
  assert.match(note(makeProject({ ledger: ledgerText({ lane: 'standard' }) })), /\(standard lane\)/);
  assert.match(note(makeProject({ ledger: ledgerText({ lane: 'quick' }) })), /\(tiny lane; ledger says quick\)/);
});

test('v0.2 right after the approval (stage not moved yet) → the lane\'s next step, not "write the spec"', () => {
  const approved = { spec_approved: T, plan_approved: T };
  assert.match(nextOf({ ...approved, lane: 'tiny' }), /^approved — set stage: build; a short test author run writes the test, then build it/);
  assert.match(nextOf({ ...approved, lane: 'standard', stage: 'plan' }), /^approved — write tasks\.md \(1–3 vertical slices\)/);
  assert.match(nextOf({ ...approved, lane: 'high-risk', stage: 'spec' }), /^approved — write tasks\.md and one context manifest per task/);
  assert.match(nextOf({ ...approved, lane: 'full', stage: 'tasks' }), /^approved — write tasks\.md and one context manifest/);
});

test('v0.2 next step per lane and stage', () => {
  const approved = { spec_approved: T, plan_approved: T };
  assert.match(nextOf({ lane: 'tiny' }), /restatement .* set awaiting: both/);
  assert.match(nextOf({ lane: 'standard' }), /spec\.md \+ rubric\.md \+ plan\.md .* set awaiting: both and ask for one approval/);
  assert.match(nextOf({ lane: 'high-risk' }), /plan-review\.md/);
  assert.match(nextOf({ ...approved, lane: 'tiny', stage: 'build' }), /^a short test author run writes the test .*then build it.*one verifier check for the whole change/);
  assert.doesNotMatch(nextOf({ ...approved, lane: 'tiny', stage: 'build' }), /tests with the code/);
  assert.match(nextOf({ ...approved, lane: 'standard', stage: 'build' }), /reports\/tests\.md.*one verifier for the whole feature/);
  assert.match(nextOf({ ...approved, lane: 'standard', stage: 'validate' }), /reports\/verify-<n>\.md/);
  assert.match(nextOf({ ...approved, lane: 'high-risk', stage: 'validate' }), /reports\/convergence\.md/);
  assert.match(nextOf({ ...approved, lane: 'tiny', stage: 'review' }), /manual review/);
  assert.match(nextOf({ ...approved, lane: 'standard', stage: 'done' }), /finished/);
  assert.match(nextOf({ lane: 'standard', stage: 'done' }), /finished/);
  assert.match(nextOf({ lane: 'full', spec_approved: T }), /^spec approved — write plan\.md/);
  assert.match(nextOf({ lane: 'tiny', awaiting: 'both' }), /^waiting for the user's approval/);
  assert.match(nextOf({ lane: 'standard', stage: 'build' }), /revoked\?.*set awaiting: both/);
});

test('v0.2 after a one-word approval the note in the same turn already shows the next step', () => {
  const root = makeProject({ ledger: ledgerText({ lane: 'standard', awaiting: 'both' }) });
  const out = onPrompt({ cwd: root, prompt: 'yes, use blue' }, { CLAUDE_PROJECT_DIR: root }, new Date(T));
  const ctx = out.hookSpecificOutput.additionalContext;
  assert.match(ctx, /User notes to apply \(from the approval message\): use blue/);
  assert.match(ctx, /spec ✓ plan ✓/);
  assert.match(ctx, /next: approved — write tasks\.md \(1–3 vertical slices\)/);
});

test('skip keyword anywhere in the message → no note', () => {
  const root = makeProject();
  assert.equal(note(root, 'quick question #nostate'), undefined);
  const custom = makeProject({ config: validConfig({ workflowState: { skipKeyword: '!quiet' } }) });
  assert.equal(note(custom, '!quiet please'), undefined);
  assert.ok(note(custom, '#nostate'));
});

test('no feature, broken ledger, unfinished settings → one line about it', () => {
  assert.match(note(makeProject({ active: null })), /no active feature/);
  assert.match(note(makeProject({ ledger: '# broken' })), /repair the ledger first/);
  assert.match(note(makeProject({ config: validConfig({ profile: null }) })), /settings are unfinished/);
});

test('plugin off, minimal profile, disabled → nothing', () => {
  assert.equal(note(makeProject({ config: null })), undefined);
  assert.equal(note(makeProject({ config: validConfig({ profile: 'minimal' }) })), undefined);
  assert.equal(note(makeProject({ config: validConfig({ disabledHooks: ['workflow-state'] }) })), undefined);
});

test('combined with an approval: ✅ for the user, both contexts for Claude, note shows the new state', () => {
  const root = makeProject({ ledger: ledgerText({ awaiting: 'spec' }) });
  const out = onPrompt({ cwd: root, prompt: 'approve spec' }, { CLAUDE_PROJECT_DIR: root }, new Date(T));
  assert.match(out.systemMessage, /^✅ Spec approved/);
  const ctx = out.hookSpecificOutput.additionalContext;
  assert.match(ctx, /recorded "approve spec"/);
  assert.match(ctx, /spec ✓ plan ✗/);
});

test('ordinary message → only the note', () => {
  const root = makeProject();
  const out = onPrompt({ cwd: root, prompt: 'hi' }, { CLAUDE_PROJECT_DIR: root });
  assert.equal(out.systemMessage, undefined);
  assert.match(out.hookSpecificOutput.additionalContext, /^<workflow-state>/);
});

test('plugin off → onPrompt returns nothing', () => {
  const root = makeProject({ config: null });
  assert.equal(onPrompt({ cwd: root, prompt: 'approve spec' }, { CLAUDE_PROJECT_DIR: root }), undefined);
});
