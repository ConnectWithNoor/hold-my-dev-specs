# ADR-0023 — The ledger is changed only by a script; one metrics line per task

**Status:** Accepted (2026-12-09)

## Context
In v0.1 the master edited the ledger by hand: about 60 edits and 45 clock reads per feature, edits that
failed when the text to replace wasn't unique, and each fact written four times (ledger, report, a
separate process log, the task table). Nothing measured whether a feature got faster.

## Decision
- After creating the ledger from the template, the master changes it **only through
  `scripts/ledger.js`** ([guides/ledger.md](../../guides/ledger.md)): `log` (adds a line with the real
  time; the script reads the clock), `set` (stage, awaiting, active task, lane), `task` (a row of the
  task table), `metrics`, and `start` (records files that were already changed before the feature, so
  the verifier doesn't blame the feature for them). One command per event.
- The script **never writes approvals** and refuses to move a finished feature; the hooks still deny any
  agent edit of approval values.
- **One place per fact:** the ledger holds one short status line per event, the details live in the
  helper's own report, and there is **no separate process log**. Helpers write their own reports; the
  master never rewrites them.
- **One metrics line per task** (when the setting `metrics` is on, the default): helper runs, minutes,
  tokens and the prompts the user answered, so it can be shown whether v0.2 is faster.
- **Kept from [ADR-0008](0008-ledger-as-record.md):** one ledger per feature, the log is only ever added
  to, task status lives only in the ledger, the status note on each message.

## Consequences
- Fewer calls and no failed edits; the time in the log is always real.
- The hooks let `node …/scripts/ledger.js` through, but they can't tell which agent runs it; the
  playbook says only the master uses it.
- Features finished with v0.1 keep their process log as a record.

**Replaces internal records:** none (first recorded here).
