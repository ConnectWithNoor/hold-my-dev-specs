# Project settings

`.claude/hold-my-dev-specs.json` holds every choice locked for this project. The `setup` skill writes it
from the user's answers: **nothing is filled in silently**; suggested values are only offered.
Template (all values `null` until asked): [templates/hold-my-dev-specs.json](../templates/hold-my-dev-specs.json).
This file switches the protections on and off, so the gate hook guards it in **every** profile: helpers
and other agents may never change it, and every change by the master shows the user a permission prompt.
While it is unfinished or broken, only the master may repair it (or anything else).

| Field | Meaning | Suggested at setup |
|---|---|---|
| `schemaVersion` | Format version of this file. `2` adds the optional keys marked "v2" below (missing or `null` = the default); version `1` files stay valid and get the same defaults | `2` (fixed) |
| `profile` | Hook strictness: `minimal` · `standard` · `strict` (see "Profiles" below) | `standard` |
| `disabledHooks` | Single hooks switched off: `plan-gate` · `verifier-integrity` · `safety` · `context-manifest` · `workflow-state` · `stop-checks` | `[]` |
| `models.strongest` | Model for verifier, test author, spec-miner | asked, no suggestion |
| `models.mid` | Model for implementer, explorer, shipper | asked, no suggestion |
| `paths.open` | Paths editable before both approvals (everything else is gated) | `["specs/**", "docs/**", "CLAUDE.md"]` (project rules and lessons are documentation, so setup and retro can always write them; helpers never write `CLAUDE.md`) |
| `paths.protected` | Paths implementers may never touch: quality configs (lint / format / typecheck + their ignore files), CI, guardrails. `specs/**` and the test paths below are always protected too, without being listed, and `.claude/**`, `.mcp.json`, every `CLAUDE.md` and `.git/**` are always guarded from helpers and other agents (write rights: [artifacts.md](artifacts.md)) | proposed from the repo |
| `paths.tests` | Where tests live. Only the test author writes here | detected from the repo, confirmed |
| `commands.test` / `lint` / `format` / `typecheck` | Commands the verifier runs; in `strict`, format / lint / typecheck also run after each reply (see "Stop checks"). `{files}` in a command is replaced by the changed **source** files. Write format commands with `{files}` (e.g. `prettier --write {files}`), not for the whole project: a whole-project formatter could change locked specs or protected files. `null` = none | detected from the repo, confirmed; setup suggests the `{files}` form |
| `verification.signals` | What the verifier can use: `browser` · `screenshot` · `logs` · `code-only` | asked |
| `verification.tools` | Plugins / MCP servers / CLIs granted for validation | asked |
| `verification.passThreshold` | Weighted rubric score needed to pass (1–10) | `7` |
| `verification.lenses` | Extra review angles: `silent-failure` · `security` | asked |
| `verification.browserBudget` | v2. Time box for browser checks per lane: `{ "tiny": { "minutes": 5, "toolCalls": 20 }, "standard": { … 15, 60 }, "high-risk": { … 25, 100 } }`; a file may set only what differs | the defaults |
| `verification.highRiskAreas` | Paths that make a change **high-risk**: the plan is reviewed before the approval, each task gets its own verifier plus one specialist verifier per active lens, and the task passes only if all of them pass. Changes outside these paths (and without public input) run in the tiny or standard lane | asked |
| `fixLoop.maxRounds` | Failed verifier rounds on a task (or the whole feature) before stopping to ask the user; each fix round resumes the original builder. v2: optional, default `2` (required in version 1) | `2` |
| `parallel` | v2. Build independent slices side by side (`true`) or one after another | `false` |
| `metrics` | v2. One metrics line per task in the ledger (helper runs, minutes, tokens, prompts) | `true` |
| `readiness.databaseCheck` | v2. `{ "command", "productionPattern" }`: a command that prints which database / environment local services use, and a regular expression (case-insensitive) that means production. Before any check that touches data, `node "${CLAUDE_PLUGIN_ROOT}/scripts/env-check.js"` runs it: exit 0 = not production, 1 = production, 2 = the command failed or printed nothing, 3 = not set up; anything but 0 stops the work. `null` = not set up | asked |
| `readiness.browserCommand` | v2. The exact command of the browser tool, tested once at setup. `null` = none | asked |
| `readiness.seedCommand` | v2. Command that fills the local database with sample data for checks. `null` = none | asked |
| `readiness.loginState` | v2. Path to a saved login state file the user creates once (e.g. a browser storage-state file), so helpers can open staff pages. **Never a password.** The file must be git-ignored (setup checks it). `null` = none | asked |
| `readiness.frontendTests` | v2. Command of the web / admin test runner, so screens are tested by a runner instead of slow browser checks. Adding one is a package install: asked first. `null` = none | asked |
| `contextManifest.maxFileBytes` / `maxTotalBytes` | Caps for pasted files | `32768` / `131072` |
| `workflowState.skipKeyword` | Word that hides the per-turn status note | `#nostate` |
| `ship.manualReview` | Where the user checks the result: `local` · `staging` | asked |
| `ship.deploy` / `ship.monitor` | How to ship and what to watch afterwards; `null` = not used | asked |
| `git.mainBranch` / `git.merge` | Main branch name; merge method `local` · `pr` | detected / asked |

When the master starts one of these helpers without naming a model, a hook fills in the tier's model
(in every profile), so a helper never silently runs on the session's, often more expensive, model.
A different model the master names on purpose is kept, and the brief notes it.

## Required fields and unfinished setup
- **May stay `null` by design** (= "not used"): `commands.*`, `ship.deploy`, `ship.monitor`,
  `verification.tools`, `verification.highRiskAreas`. Lists may also be empty `[]`.
- **Optional** (missing or `null` = the default): the keys marked v2, and in version 2 also
  `fixLoop.maxRounds`.
- **Required:** every other field.
- A required field still `null` means **setup isn't finished** (for example, it was interrupted). Then
  gated edits are blocked, the same as for a broken ledger header; reading and editing `specs/` and this
  file stay allowed, and the agent offers to finish `setup`.

## Profiles
| Hook | minimal | standard | strict |
|---|---|---|---|
| Approval recorder + plan gate | ✅ | ✅ | ✅ |
| Verifier integrity (builders can't touch protected paths) | ✅ | ✅ | ✅ |
| Safety copy (Never do / Ask first) | ❌ | ✅ | ✅ |
| Context manifest (pastes listed files into helper briefs) | ❌ | ✅ | ✅ |
| Workflow-state note (2–3 lines per turn) | ❌ | ✅ | ✅ |
| Stop checks (format / lint / typecheck changed files after each reply) | ❌ | ❌ | ✅ |
| Master locked out of protected and test paths too (`specs/**` excepted) | ❌ | ❌ | ✅ |

The approval hook can't be disabled while the plan gate is on: the gate would never open.

## Safety copy (standard / strict)
For users without their own safety hooks, the plugin guards every tool call in projects that have this
settings file:
- **Never do → blocked:** reading, printing or committing secrets (`.env*` except `.env.example` /
  `.sample` / `.template` / `.dist`, keys, `~/.ssh`, `~/.aws`, credential files; secret values in what a
  commit would add); recursive deletes of `/`, `~` or anything outside the project; disk tools (`mkfs`,
  `dd` to a disk, …); force-pushing or deleting main/master; running a downloaded script straight in a
  shell. Also when wrapped in `sh -c`, `sudo`, subshells.
- **Ask first → permission prompt**, with a note on what Claude should have told the user (what changes,
  how to undo it, which instruction led here): pushing, GitHub changes, publishing, deploying, copying to
  other machines, sending data to another machine or email, git actions that can lose work
  (`reset --hard`, `clean -f`, `stash drop` / `clear`, branch delete, history rewrites, `git checkout .`
  or a pattern), database deletes and migrations, deleting files outside the project, `sudo`,
  `chmod 777`, system and package installs, changing Claude configuration, committing or merging on
  main/master.
- **No prompt for local, recoverable work** on a feature branch (any branch but `main` / `master`):
  `rm` of files or folders inside the project (not the project folder itself or `.git`), `rm` inside
  Claude's scratchpad (`/tmp/claude-<uid>/…`, on any branch), `git stash` (save, apply, pop, list,
  show), `git checkout -- <file>` and `git restore <file>`, `curl` that sends data only to `localhost`,
  `127.0.0.1`, `0.0.0.0` or `[::1]`, and read-only commands (`ls`, `cat`, `grep`, `git diff`, …) that
  only name Claude configuration files. On main/master the same `rm`, stash and checkout actions ask.
  git's global options (`git -C <dir> …`) are seen through: the check reads the real subcommand.
- Secret **reads** (Read / Grep) are checked in the read hook, which never blocks because of its own
  error: a broken script must not stop every read in every session. Grep is also denied when its `glob`
  names secret files (e.g. `.env*`), but a Grep over a whole folder can still reach them. For a hard
  line that needs no script, use Claude Code's own deny rules (README, "What the protections can and
  can't do").
- **Turn it off on a machine** that has its own safety hooks: set `HOLD_MY_DEV_SPECS_SAFETY=off` in the
  `env` section of `~/.claude/settings.json`. In a project: profile `minimal`, or `"safety"` in
  `disabledHooks`. Broken or unfinished settings keep it on.

## Stop checks (strict)
Only while building (both approvals in, stage `build` or `validate`), and only when **source** files
changed since the last check (git working tree; without git: every reply), the hook runs
`commands.format`, `lint` and `typecheck` (each up to 2 minutes). Source files = everything except
`specs/`, `paths.open`, `paths.tests`, `paths.protected` and this settings file; only source files go
into `{files}`. Before approval nothing runs, because source code can't be fixed then anyway. If one fails, Claude gets
the error and **one** more turn to fix it; if it still fails, the user sees one ⚠ line and Claude stops.
Changes the formatter makes itself don't trigger another run.
If verifier and builder map to the same model, setup warns (the critic should differ from the builder).

## Allow rules for the project's commands (optional)
In `acceptEdits` mode every `npm test` (or other configured command) asks for permission, for the master and
for every helper. Setup offers Claude Code **allow rules** so these commands run without asking. The rules
live in Claude Code's own settings, not in this file:
- **One rule per configured command**, in the form `Bash(<command> *)` (Claude Code's permissions docs:
  the space before `*` matters, and the rule also matches the bare command). For a `{files}` command, use
  the part before `{files}`: `prettier --write {files}` → `Bash(prettier --write *)`. Only the commands set
  in `commands`, exactly as written: a rule for `npm test` doesn't allow `node --test`.
- **Where (asked):** `.claude/settings.json` = shared with everyone who clones the repo (committed with
  the setup files), or `.claude/settings.local.json` = only this user (personal, not committed; check
  with `git check-ignore -q .claude/settings.local.json`, and if it isn't ignored, offer to add it to
  `.gitignore`). Or no rules: every run then asks.
- **Write only what was approved.** Read the file first if it exists; add the missing rules to
  `permissions.allow` and keep everything else. Claude Code asks permission for files in `.claude/`.
  Helpers and other agents may never change either file (the gate hook denies it).
- **An allowed command is only safe if builders can't change what it runs.** For each rule, name the file
  that decides what the command does — `package.json` for `npm test` / `npm run …`, `Makefile` for
  `make …`, `pyproject.toml` / `tox.ini` / `noxfile.py` for those tools, the script itself for
  `./scripts/…`. If that file isn't covered by `paths.protected`, **warn** and suggest adding it: otherwise
  an implementer could change the script behind the rule and run anything without a prompt.

## Allow rules for the plugin's scripts (optional)
The master runs two plugin scripts many times per feature: the ledger script and the database guard.
Setup offers one allow rule each, in the same file as the command rules, with the plugin's real folder
(what `${CLAUDE_PLUGIN_ROOT}` stands for at setup time):
`Bash(node "<plugin folder>/scripts/ledger.js" *)` and `Bash(node "<plugin folder>/scripts/env-check.js")`.
The folder name holds the plugin version, so after a plugin update the rules no longer match and each
run asks again; run `setup` to replace them. The ledger script never writes approval values, and
`env-check` runs only the command in this settings file, which helpers can't change.

## Upgrading a version 1 file
Version 1 files stay valid. Setup offers to upgrade one in place: keep every value, set
`schemaVersion: 2`, and ask only the new v2 questions (readiness, `parallel`, `metrics`, browser budget;
`fixLoop.maxRounds` may stay). Nothing changes until the user confirms the table of new values.
