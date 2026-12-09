'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { handlePrompt } = require('../../hooks/scripts/lib/approvals');
const { parseHeader } = require('../../hooks/scripts/lib/ledger');
const { validConfig, ledgerText, makeProject } = require('../helpers');

const NOW = new Date('2026-11-18T19:20:00Z');
const T0 = '2026-11-18T18:00:00Z';

function say(root, prompt) {
  return handlePrompt({ hook_event_name: 'UserPromptSubmit', cwd: root, prompt }, { CLAUDE_PROJECT_DIR: root }, NOW);
}
const ledgerOf = (root) => fs.readFileSync(path.join(root, 'specs/001-login/ledger.md'), 'utf8');
const headerOf = (root) => parseHeader(ledgerOf(root)).header;

test('exact phrase while awaiting → recorded, confirmation shown, log line added', () => {
  const root = makeProject({ ledger: ledgerText({ awaiting: 'spec' }) });
  const out = say(root, 'approve spec');
  assert.match(out.systemMessage, /^✅ Spec approved \d\d:\d\d$/);
  assert.equal(out.hookSpecificOutput.hookEventName, 'UserPromptSubmit');
  const h = headerOf(root);
  assert.equal(h.spec_approved, '2026-11-18T19:20:00Z');
  assert.equal(h.awaiting, 'none');
  assert.equal(h.plan_approved, 'no');
  assert.match(ledgerOf(root), /- 2026-11-18T19:20:00Z — spec approved \(approval phrase received\)\n$/);
});

test('trimmed and case-insensitive', () => {
  const root = makeProject({ ledger: ledgerText({ awaiting: 'spec' }) });
  say(root, '  Approve SPEC \n');
  assert.equal(headerOf(root).spec_approved, '2026-11-18T19:20:00Z');
});

test('v0.2 near miss: "approve …" while nothing is awaited → hint, nothing recorded; long messages and other projects stay silent', () => {
  const idle = makeProject({ ledger: ledgerText({ awaiting: 'none' }) });
  const before = ledgerOf(idle);
  for (const msg of ['approve it', 'approved', 'Approve the spec']) {
    assert.equal(say(idle, msg).systemMessage, 'ℹ hold-my-dev-specs: not recorded — the ledger is not waiting for an approval.', msg);
  }
  assert.equal(ledgerOf(idle), before);
  assert.equal(say(idle, 'approve this spec after you fix the typo in AC1.2'), undefined, '30 characters or more: an ordinary message');
  assert.equal(say(makeProject({ config: null }), 'approve spec.'), undefined, 'no plugin settings: silent');
  assert.equal(say(makeProject({ config: null }), 'yes'), undefined);
});

// ── v0.2 one approval ─────────────────────────────────────────────────────
test('v0.2 every approval word, any case, punctuation ignored → approves everything awaited', () => {
  for (const msg of ['yes', 'Y', 'approve', 'Approved.', 'OK', 'okay!', 'go', 'Go ahead', 'LGTM', 'yes, approved', 'approve spec.', 'approve  plan']) {
    const root = makeProject({ ledger: ledgerText({ awaiting: 'both' }) });
    const out = say(root, msg);
    assert.match(out.systemMessage, /^✅ Spec and plan approved \d\d:\d\d/, msg);
    const h = headerOf(root);
    assert.equal(h.spec_approved, '2026-11-18T19:20:00Z', msg);
    assert.equal(h.plan_approved, '2026-11-18T19:20:00Z', msg);
    assert.equal(h.awaiting, 'none', msg);
    assert.match(ledgerOf(root), /- 2026-11-18T19:20:00Z — spec and plan approved \(approval phrase received\)\n$/, msg);
  }
});

test('v0.2 extra words after the approval word → recorded, and passed to Claude as notes to apply', () => {
  const root = makeProject({ ledger: ledgerText({ awaiting: 'both' }) });
  const out = say(root, 'Yes — but make the button blue and keep the old label.');
  assert.match(out.systemMessage, /^✅ Spec and plan approved \d\d:\d\d — your notes go to Claude$/);
  const ctx = out.hookSpecificOutput.additionalContext;
  assert.match(ctx, /recorded the user's approval \("yes": spec and plan approved\) in specs\/001-login\/ledger\.md at 2026-11-18T19:20:00Z/);
  assert.match(ctx, /\nUser notes to apply \(from the approval message\): but make the button blue and keep the old label\.$/);
  assert.doesNotMatch(say(makeProject({ ledger: ledgerText({ awaiting: 'both' }) }), 'yes').hookSpecificOutput.additionalContext, /User notes/);
});

test('v0.2 tiny lane: the restatement is approved with the same one reply', () => {
  const root = makeProject({ ledger: ledgerText({ lane: 'tiny', awaiting: 'both' }), docs: null });
  assert.match(say(root, 'ok').systemMessage, /^✅ Spec and plan approved/);
  assert.equal(headerOf(root).plan_approved, '2026-11-18T19:20:00Z');
});

test('v0.2 one approval follows what is awaited: spec only, or plan only after the spec', () => {
  const spec = makeProject({ ledger: ledgerText({ awaiting: 'spec' }) });
  assert.match(say(spec, 'yes').systemMessage, /^✅ Spec approved/);
  assert.equal(headerOf(spec).plan_approved, 'no');
  const plan = makeProject({ ledger: ledgerText({ awaiting: 'plan', spec_approved: T0 }) });
  assert.match(say(plan, 'lgtm').systemMessage, /^✅ Plan approved/);
  assert.equal(headerOf(plan).spec_approved, T0);
  const early = makeProject({ ledger: ledgerText({ awaiting: 'plan' }) });
  assert.match(say(early, 'yes').systemMessage, /spec must be approved first/);
  assert.equal(headerOf(early).plan_approved, 'no');
});

test('v0.2 no / wait / stop / change, questions, hold words and ordinary sentences approve nothing', () => {
  const root = makeProject({ ledger: ledgerText({ awaiting: 'both' }) });
  const before = ledgerOf(root);
  for (const msg of ['no', 'No, change the title', 'wait', 'stop', 'change AC1 first', 'please approve', 'looks good to me',
    'go back to the spec', 'going well', 'yesterday was fine', '<task-notification>ok</task-notification>', '']) {
    const out = say(root, msg);
    assert.ok(out === undefined || /not recorded/.test(out.systemMessage), msg);
  }
  for (const msg of ['yes?', 'ok, but why X?', 'ok wait', 'yes but wait for the logo', 'ok, let me think', 'Yes, hold on', 'ok not yet', 'okay so what about X', 'yes can you add a test first']) {
    assert.match(say(root, msg).systemMessage, /^ℹ hold-my-dev-specs: not recorded — .*To approve, reply starting with "yes"/, msg);
  }
  assert.equal(ledgerOf(root), before);
});

test('v0.2 an ordinary "yes" / "ok" while nothing is awaited stays silent and records nothing', () => {
  const root = makeProject();
  const before = ledgerOf(root);
  for (const msg of ['yes', 'ok', 'go ahead', 'lgtm']) assert.equal(say(root, msg), undefined, msg);
  assert.equal(ledgerOf(root), before);
});

test('v0.2 revoke, then one approval restores both', () => {
  const root = makeProject({ ledger: ledgerText({ spec_approved: T0, plan_approved: T0, stage: 'build' }) });
  const out = say(root, 'revoke');
  assert.match(out.systemMessage, /^↩ Approvals revoked — the plan gate is closed \d\d:\d\d\. Reply "yes" to approve again$/);
  assert.match(out.hookSpecificOutput.additionalContext, /awaits one new approval \(awaiting: both\)/);
  assert.equal(headerOf(root).awaiting, 'both');
  assert.match(say(root, 'yes, same as before').systemMessage, /^✅ Spec and plan approved/);
  const h = headerOf(root);
  assert.equal(h.spec_approved, '2026-11-18T19:20:00Z');
  assert.equal(h.plan_approved, '2026-11-18T19:20:00Z');
});

test('v0.2 one approval needs working settings and an active feature, and stays silent otherwise', () => {
  assert.equal(say(makeProject({ config: validConfig({ profile: null }), ledger: ledgerText({ awaiting: 'both' }) }), 'yes'), undefined);
  assert.equal(say(makeProject({ active: null }), 'yes'), undefined);
  assert.equal(say(makeProject({ ledger: '# broken' }), 'ok'), undefined);
  const off = makeProject({ config: validConfig({ disabledHooks: ['plan-gate'] }), ledger: ledgerText({ awaiting: 'both' }) });
  assert.equal(say(off, 'yes'), undefined);
  assert.equal(headerOf(off).spec_approved, 'no');
});

test('phrase while not awaiting → not recorded, says why', () => {
  const root = makeProject();
  const before = ledgerOf(root);
  assert.match(say(root, 'approve spec').systemMessage, /not waiting for an approval/);
  assert.equal(ledgerOf(root), before);
});

test('wrong stage → not recorded', () => {
  const root = makeProject({ ledger: ledgerText({ awaiting: 'spec' }) });
  const before = ledgerOf(root);
  assert.match(say(root, 'approve plan').systemMessage, /waiting for "approve spec"/);
  assert.equal(ledgerOf(root), before);
});

test('approve plan before the spec is approved → not recorded, gate stays closed', () => {
  const root = makeProject({ ledger: ledgerText({ awaiting: 'plan' }) });
  assert.match(say(root, 'approve plan').systemMessage, /spec must be approved first/);
  assert.equal(headerOf(root).plan_approved, 'no');
});

test('approve plan after spec approval → recorded', () => {
  const root = makeProject({ ledger: ledgerText({ awaiting: 'plan', spec_approved: T0 }) });
  assert.match(say(root, 'approve plan').systemMessage, /^✅ Plan approved/);
  assert.equal(headerOf(root).plan_approved, '2026-11-18T19:20:00Z');
  assert.equal(headerOf(root).spec_approved, T0);
});

test('approve both while awaiting both → both recorded', () => {
  const root = makeProject({ ledger: ledgerText({ lane: 'quick', awaiting: 'both' }) });
  assert.match(say(root, 'approve both').systemMessage, /^✅ Spec and plan approved/);
  const h = headerOf(root);
  assert.equal(h.spec_approved, '2026-11-18T19:20:00Z');
  assert.equal(h.plan_approved, '2026-11-18T19:20:00Z');
});

test('approve both while awaiting only the spec → not recorded', () => {
  const root = makeProject({ ledger: ledgerText({ awaiting: 'spec' }) });
  say(root, 'approve both');
  assert.equal(headerOf(root).spec_approved, 'no');
});

test('revoke at any time → approvals cleared, gate closed, confirmation', () => {
  const root = makeProject({ ledger: ledgerText({ spec_approved: T0, plan_approved: T0, stage: 'build' }) });
  assert.match(say(root, 'revoke').systemMessage, /^↩ Approvals revoked/);
  const h = headerOf(root);
  assert.equal(h.spec_approved, 'no');
  assert.equal(h.plan_approved, 'no');
  assert.equal(h.stage, 'build'); // the master moves the stage back itself
  assert.equal(h.awaiting, 'both'); // v0.2: one new approval restores both
});

test('ordinary messages are untouched and produce no output', () => {
  const root = makeProject({ ledger: ledgerText({ awaiting: 'spec' }) });
  const before = ledgerOf(root);
  assert.equal(say(root, 'looks good to me'), undefined);
  assert.equal(say(root, 'can you explain AC2'), undefined);
  assert.equal(ledgerOf(root), before);
});

test('plugin off → nothing, even for an approval phrase', () => {
  assert.equal(say(makeProject({ config: null }), 'approve spec'), undefined);
});

test('unfinished settings, no active feature, broken ledger → warning, nothing recorded', () => {
  assert.match(say(makeProject({ config: validConfig({ profile: null }) }), 'approve spec').systemMessage, /settings are unfinished/);
  assert.match(say(makeProject({ active: null }), 'approve spec').systemMessage, /no active feature/);
  assert.match(say(makeProject({ ledger: '# broken' }), 'approve spec').systemMessage, /nothing recorded/);
});

test('plan gate disabled → approval recorder is off too', () => {
  const root = makeProject({ config: validConfig({ disabledHooks: ['plan-gate'] }), ledger: ledgerText({ awaiting: 'spec' }) });
  assert.equal(say(root, 'approve spec'), undefined);
  assert.equal(headerOf(root).spec_approved, 'no');
});
