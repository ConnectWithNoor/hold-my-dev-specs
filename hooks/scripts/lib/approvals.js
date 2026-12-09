'use strict';
// UserPromptSubmit: records the user's approvals in the active ledger. Rules: guides/ledger.md.
// This hook also fires for helper reports, /loop, other sessions — the awaiting rule, the narrow
// first-word match and the visible confirmation are what make it safe.
//
// Two ways to approve, both only from the user's own message:
// - one approval (v0.2): while an approval is awaited, a message whose first word is one of
//   APPROVAL_WORDS approves everything awaited. Extra words are allowed: they are passed to Claude as
//   notes to apply. A question (any "?", or a question word right after: "ok so what about …") or a
//   hold word right after ("ok, wait …") approves nothing; the user gets a one-line hint.
// - the exact v0.1 phrases: "approve spec", "approve plan", "approve both", and "revoke".
const fs = require('fs');
const path = require('path');
const { projectRoot, loadConfig } = require('./project');
const { loadActiveLedger, setHeaderValues, isApproved } = require('./ledger');
const { isHookEnabled } = require('./profile');

const PHRASES = { 'approve spec': 'spec', 'approve plan': 'plan', 'approve both': 'both', revoke: 'revoke' };
const APPROVAL_WORDS = ['yes', 'y', 'approve', 'approved', 'ok', 'okay', 'go', 'lgtm'];
// Words right after the approval word that mean "not yet" ("ok, wait", "yes but hold on", "ok let me think").
const HOLD = /^(?:but\s+)?(?:wait|hold|stop|not yet|let me|no\b|don'?t approve)/;
// A question without a question mark ("ok so what about X", "yes can you …").
const QUESTION = /^(?:(?:so|but|and)\s+)?(?:what|why|how|when|where|which|who|can|could|should|would|will|is|are|do|does|did)\b/;

const utcStamp = (d) => d.toISOString().replace(/\.\d{3}Z$/, 'Z');
const localTime = (d) => d.toTimeString().slice(0, 5);
const notice = (text) => ({ systemMessage: text });
const WHAT = { spec: 'Spec approved', plan: 'Plan approved', both: 'Spec and plan approved' };

function writeAtomic(file, text) {
  const tmp = path.join(path.dirname(file), `.${path.basename(file)}.${process.pid}.tmp`);
  fs.writeFileSync(tmp, text);
  fs.renameSync(tmp, file);
}

// The message as a one-approval reply. → null (not one) · { word, notes } · { word, held: reason }
// The message must start with a letter (tags such as "<task-notification>" never count); the first
// word is compared without upper/lower case and without punctuation ("Yes," "LGTM!" "ok.").
function parseApproval(raw) {
  if (!/^[a-z]/i.test(raw)) return null;
  const m = raw.match(/^(\S+)\s*([\s\S]*)$/);
  const word = m[1].toLowerCase().replace(/[^a-z]/g, '');
  if (!APPROVAL_WORDS.includes(word)) return null;
  // "go" also starts ordinary sentences ("go back to the spec"): it counts alone, before punctuation,
  // or as "go ahead".
  if (word === 'go' && !/^go(?:$|[^a-z\s]|\s+ahead\b)/i.test(raw)) return null;
  const notes = m[2].replace(/^[\s,.;:!—–-]+/, '').trim();
  if (raw.includes('?') || QUESTION.test(notes.toLowerCase())) return { word, held: 'a message with a question approves nothing' };
  if (HOLD.test(notes.toLowerCase())) {
    return { word, held: `"${m[1]} ${notes.split(/\s+/).slice(0, 2).join(' ')}" sounds like "not yet"` };
  }
  return { word, notes };
}

// A short message that starts with "approve" while nothing is awaited records nothing; the user gets
// a hint instead of silence.
function nearMiss(text, input, env) {
  if (!text.startsWith('approve') || text.length >= 30) return undefined;
  const root = projectRoot(input, env);
  const cfg = loadConfig(root);
  if (cfg.status !== 'ok' || !isHookEnabled('approval-recorder', cfg.config, env)) return undefined;
  const ledger = loadActiveLedger(root);
  if (ledger.status === 'ok' && ledger.header.awaiting !== 'none') return undefined;
  return notice('ℹ hold-my-dev-specs: not recorded — the ledger is not waiting for an approval.');
}

function record(ledger, changes, done, now, additionalContext, extraNote = '') {
  const stamp = utcStamp(now);
  const filled = Object.fromEntries(Object.entries(changes).map(([k, v]) => [k, v === 'NOW' ? stamp : v]));
  let text = setHeaderValues(ledger.text, filled);
  if (!text.endsWith('\n')) text += '\n';
  text += `- ${stamp} — ${done.toLowerCase()} (approval phrase received)\n`;
  writeAtomic(ledger.file, text);
  const icon = changes.spec_approved === 'no' ? '↩' : '✅';
  return {
    systemMessage: `${icon} ${done} ${localTime(now)}${extraNote}`,
    hookSpecificOutput: { hookEventName: 'UserPromptSubmit', additionalContext: additionalContext(stamp) },
  };
}

// What an approval of `awaiting` changes, or a reason it can't be recorded.
function approvalOf(awaiting, h) {
  if (awaiting === 'plan' && !isApproved(h.spec_approved)) return { refuse: 'the spec must be approved first' };
  if (awaiting === 'spec') return { changes: { spec_approved: 'NOW', awaiting: 'none' } };
  if (awaiting === 'plan') return { changes: { plan_approved: 'NOW', awaiting: 'none' } };
  return { changes: { spec_approved: 'NOW', plan_approved: 'NOW', awaiting: 'none' } };
}

// The active ledger when this project uses the approval hook, else { out } to return.
function activeLedger(input, env, quiet) {
  const root = projectRoot(input, env);
  const cfg = loadConfig(root);
  if (cfg.status === 'absent') return { out: undefined };
  if (cfg.status !== 'ok') return { out: quiet ? undefined : notice(`⚠ hold-my-dev-specs: project settings are ${cfg.status} — nothing recorded. Finish setup first.`) };
  if (!isHookEnabled('approval-recorder', cfg.config, env)) return { out: undefined };
  const ledger = loadActiveLedger(root);
  if (ledger.status === 'none') return { out: quiet ? undefined : notice('ℹ hold-my-dev-specs: no active feature — nothing recorded.') };
  if (ledger.status === 'broken') return { out: quiet ? undefined : notice(`⚠ hold-my-dev-specs: ${ledger.reason} — nothing recorded.`) };
  return { ledger };
}

function handlePrompt(input, env, now = new Date()) {
  const raw = typeof input.prompt === 'string' ? input.prompt.trim() : '';
  const said = raw.toLowerCase();
  const phrase = PHRASES[said];
  if (phrase) return handlePhrase(phrase, said, input, env, now);
  const reply = parseApproval(raw);
  if (!reply) return nearMiss(said, input, env);
  return handleReply(reply, said, input, env, now);
}

// The exact v0.1 phrases and "revoke".
function handlePhrase(phrase, said, input, env, now) {
  const { out, ledger } = activeLedger(input, env, false);
  if (!ledger) return out;
  const h = ledger.header;
  const context = (stamp) => `hold-my-dev-specs: recorded "${said}" in ${ledger.rel} at ${stamp}.`;
  if (phrase === 'revoke') {
    // Approvals cleared; the ledger awaits one new approval of everything, so a single "yes" restores it.
    return record(ledger, { spec_approved: 'no', plan_approved: 'no', awaiting: 'both' },
      'Approvals revoked — the plan gate is closed', now,
      (stamp) => `${context(stamp)} The ledger now awaits one new approval (awaiting: both): ask what should change; the user's next "yes" approves again.`,
      '. Reply "yes" to approve again');
  }
  if (h.awaiting !== phrase) {
    const waiting = h.awaiting === 'none' ? 'is not waiting for an approval' : `is waiting for "approve ${h.awaiting}" (or a reply starting with "yes")`;
    return notice(`ℹ hold-my-dev-specs: not recorded — the ledger ${waiting}.`);
  }
  const a = approvalOf(phrase, h);
  if (a.refuse) return notice(`ℹ hold-my-dev-specs: not recorded — ${a.refuse}.`);
  return record(ledger, a.changes, WHAT[phrase], now, context);
}

// One approval: a reply starting with yes / ok / approve … while an approval is awaited.
function handleReply(reply, said, input, env, now) {
  const { out, ledger } = activeLedger(input, env, true);
  if (!ledger) return out;
  const h = ledger.header;
  if (h.awaiting === 'none') {
    return reply.word.startsWith('approve') && said.length < 30
      ? notice('ℹ hold-my-dev-specs: not recorded — the ledger is not waiting for an approval.')
      : undefined; // an ordinary "ok" / "yes" in conversation
  }
  if (reply.held) {
    return notice(`ℹ hold-my-dev-specs: not recorded — ${reply.held}. To approve, reply starting with "yes" (extra words become notes for Claude).`);
  }
  const a = approvalOf(h.awaiting, h);
  if (a.refuse) return notice(`ℹ hold-my-dev-specs: not recorded — ${a.refuse}.`);
  const done = WHAT[h.awaiting];
  const context = (stamp) => {
    const lines = [`hold-my-dev-specs: recorded the user's approval ("${reply.word}": ${done.toLowerCase()}) in ${ledger.rel} at ${stamp}.`];
    if (reply.notes) lines.push(`User notes to apply (from the approval message): ${reply.notes}`);
    return lines.join('\n');
  };
  return record(ledger, a.changes, done, now, context, reply.notes ? ' — your notes go to Claude' : '');
}

module.exports = { PHRASES, APPROVAL_WORDS, parseApproval, handlePrompt };
