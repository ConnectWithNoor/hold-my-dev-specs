# Ledger format

`specs/<feature>/ledger.md` is the feature's progress record. Hooks read its **header**, so the header
format is strict. Template: [templates/ledger.md](../templates/ledger.md).

## Header
The first lines of the file, between two `---` lines. One `key: value` per line, lowercase keys,
no quotes, nothing else inside the block.

| Key | Values | Written by |
|---|---|---|
| `feature` | folder name, e.g. `001-login` | master (when creating the ledger) |
| `lane` | `tiny` · `standard` · `high-risk` (older ledgers: `quick` = tiny, `full` = high-risk) | master |
| `stage` | `spec` · `plan` · `tasks` · `build` · `validate` · `review` · `ship` · `done` | master |
| `awaiting` | `none` · `both` (spec and plan, or the tiny restatement, approved together); older ledgers may say `spec` or `plan` | master; the hook sets it back to `none` |
| `spec_approved` | `no` · time of approval, e.g. `2026-11-18T19:20:00Z` | **approval hook only** |
| `plan_approved` | `no` · time of approval | **approval hook only** |
| `active_task` | task id, e.g. `T03`, or `none` | master |
| `preexisting_changes` | files already changed when the feature started (`, ` between them), or `none`; optional | **`ledger.js start` only** |

Times are UTC in ISO 8601 (`YYYY-MM-DDTHH:MM:SSZ`); the ✅ line shows local time.

## Writing it: the ledger script
After creating the ledger from the template with Write, the master changes it only with
`node "${CLAUDE_PLUGIN_ROOT}/scripts/ledger.js" <command>`. The script reads the clock itself, never
touches the approval values and refuses with exit code 1 and a reason:

| Command | What it does |
|---|---|
| `log "<text>"` | adds `- <UTC time> — <text>` to the log |
| `set <field>=<value> [...]` | `stage`, `awaiting`, `active_task`, `lane` only; a `done` feature stays done |
| `task <id> status=<value> [round=<n>] [report=<path>]` | adds or updates the task's row in the task table (round and report stay as they were unless given) and logs it |
| `metrics <task> runs=<n> minutes=<n> tokens=<n> prompts=<n>` | one metrics line per task (all four numbers); does nothing when the settings say `metrics: false` |
| `start` | right after the feature folder is created: writes `preexisting_changes` from `git status` and logs it |

Only the master runs it (helpers write their reports instead).

## Rules the hooks enforce
- **Approving.** While `awaiting` is `both`, a user message whose first word is yes, y, approve,
  approved, ok, okay, go (or `go ahead`) or lgtm approves spec and plan together: the hook writes both
  times, sets `awaiting: none`, adds a log line, and shows `✅ Spec and plan approved 19:20`. Words after
  the first one are notes: the user sees `— your notes go to Claude`, and Claude gets them as "User
  notes to apply". Not an approval: another first word, a question, or a "not yet" (`ok, wait`,
  `yes but hold on`) — the hook answers with a one-line hint. The exact phrases `approve spec`,
  `approve plan` and `approve both` still work. The master never logs approvals itself.
- **Revoking.** A whole message of exactly `revoke` sets both approvals to `no`, sets `awaiting: both`
  and shows a one-line confirmation; the user's next "yes" approves again.
- **No agent writes approvals.** The hook compares the header before and after each agent edit of the
  ledger: if `spec_approved` or `plan_approved` would change, the edit is denied. The script refuses
  them too.
- **Gate.** Edits outside the project's open paths are blocked until **both** `spec_approved` and
  `plan_approved` are times and the feature is not `done`. Standard and high-risk also need `spec.md`
  and `plan.md` in the feature folder; tiny needs no files.
- **`done` is final.** A finished feature's old approvals never open the gate, and no agent may change
  `stage` away from `done`. New work = a new feature.
- **Approved documents are locked.** While the approvals are times, that feature's `spec.md`,
  `rubric.md` and `plan.md` can't be changed by anyone, the master included. To change one: the user
  types `revoke`, the master makes the change, then asks for the one approval again. `tasks.md` stays
  editable: it is the master's breakdown, written after approval.
- **Broken header** (missing block, missing key, unknown value): gated edits are blocked; reading and
  editing `specs/` and the project settings stay allowed so the file can be repaired.
- **Limit — best-effort, not airtight.** File tools (Edit, Write…) are always checked; shell commands
  only for common patterns. A script run by an interpreter (`python -c`, `node -e`, a script file) can
  still change files, ledger approvals included, without the hooks seeing it. The rules guard against
  careless agents, not malicious ones; the verifier's diff check is the backstop.

## Body
Two sections, written by the script:
```markdown
## Tasks
| Task | Status | Round | Report |
|---|---|---|---|
| T01 | verified | 1 | reports/verify-1.md |

## Log
- 2026-11-18T19:20:00Z — spec and plan approved (yes)
- 2026-11-18T19:58:00Z — T01: verified, round 1, reports/verify-1.md
- 2026-11-18T19:58:30Z — metrics T01: runs=3 minutes=38 tokens=410000 prompts=0
```
Task status values: `todo` · `in-progress` · `verifying` · `fixing` · `verified` · `failed` · `blocked`.
`Round` counts verifier rounds (cap: `fixLoop.maxRounds`, default 2).

The log is a record, like a decision record (ADR): an intentional exception to the freshness rule.
Never prune or rewrite it; only add lines.
