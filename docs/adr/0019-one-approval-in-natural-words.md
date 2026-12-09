# ADR-0019 — One approval in natural words; extra words become notes

**Status:** Accepted (2026-12-09)

## Context
In v0.1 the user typed exact phrases (`approve spec`, then `approve plan`, or `approve both`), and a
message with anything added recorded nothing ([ADR-0005](0005-approval-by-exact-phrase.md)). In real use
2–3 approval messages per feature were silently ignored because they had extra words, and `revoke`
cleared both approvals, so a one-sentence fix to the spec needed two new approvals (about 9.5 minutes).
The safety idea behind it was right: only the user's own message may approve, never an agent.

## Decision
- **One approval** covers spec and plan together (tiny lane: the restatement). The agent shows both at
  once, with the lane and its reason.
- While the ledger waits for it (`awaiting: both`), a message whose **first word** is `yes`, `y`,
  `approve`, `approved`, `ok`, `okay`, `go` (or `go ahead`) or `lgtm` approves. Upper or lower case
  doesn't matter.
- **Extra words are notes.** The user sees `✅ Spec and plan approved 19:20 — your notes go to Claude`,
  and the agent receives them as "User notes to apply". A note that changes a requirement or the lane is
  treated as a spec change (`revoke`, change, approve again).
- **Not an approval:** another first word, a question (a `?` or a question word later in the message),
  or a "not yet" such as `ok, wait`, `yes but hold on`, `ok let me think`. The hook answers with one
  line saying how to approve.
- **Kept from ADR-0005:** only the prompt hook writes approval times into the ledger; agents can never
  write them (the hook denies the edit, and the ledger script refuses); approved documents are locked;
  `revoke` (the whole message) takes the approval back at any time, and the next "yes" approves again.
  The old exact phrases still work.

## Consequences
- No more lost approvals, and one round trip instead of two.
- A short reply such as "ok" now approves while an approval is awaited. The agent always says that an
  approval is awaited and what a "yes" will do, and the ✅ line shows when one was recorded.
- **Known limit (unchanged):** the hook sees only the message text. A prompt the main agent sends
  itself (scheduled or repeated) at the moment an approval is awaited would count; the ✅ line makes it
  visible.

**Replaces internal records:** none (first recorded here).
