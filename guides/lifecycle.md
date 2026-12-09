# Feature lifecycle — the master's playbook

How the master (the main Claude session) takes one change from idea to shipped. The `feature` skill
follows this file. File formats: [artifacts.md](artifacts.md), [ledger.md](ledger.md); settings:
[project-config.md](project-config.md). Hooks enforce the gate, the approvals and who may write what;
this playbook says what to do so they never need to stop you.

```
intent → lane → spec + plan + plan check ──one approval──→ tests → build → verify ⇄ fix → final check → review → ship → done
tiny:  intent → restatement ──one approval──→ build with its test → one check → final check → review → ship → done
```

## Ground rules
- **One active feature** at a time (`specs/ACTIVE`). If one is open and the user wants something new,
  ask: finish it first, or pause it (point `ACTIVE` at the new one; the old ledger keeps its state).
- **Ask everything before the approval.** All questions belong in the interview. After the approval you
  work alone until "ready for your review" — no "go" between tasks, no check-ins. You stop only for:
  a real spec contradiction, the fix-round cap, a non-zero `env-check`, or an action the safety rules
  ask for (push, merge into the main branch, install, production data, anything leaving the machine).
- **The ledger is the record, written by the script.** Create it once with Write from the template;
  after that change it **only** with `node "${CLAUDE_PLUGIN_ROOT}/scripts/ledger.js"`:
  `log "<text>"` (adds a line with the real UTC time), `set <field>=<value>` (stage, awaiting,
  active_task, lane), `task <id> status=<value> [round=<n>] [report=<path>]` (the task table, with a log
  line), `metrics <task> runs=<n> minutes=<n> tokens=<n> prompts=<n>`, `start`. One command per event.
  Never write approval values or log approvals: the approval hook does both. Exit 1 = refused, the
  reason is printed; fix the cause, don't edit the ledger by hand instead.
- **One place per fact.** Detail lives in the helper's report, the ledger holds one status line; there
  is no separate process log. Helpers write their own reports; never write or rewrite one for them.
- **A refused command → no variants.** If a command is refused, don't retry it in another spelling
  (`node --test` for `npm test`, a `cd` in front, a different flag): tell the user what was refused and
  why it is needed. The same rule is in every helper's instructions.
- **Write specs and plans with Write / Edit**, never through shell redirection (`>`, `sed -i`, `tee`).
- **Read with the Read tool**, not shell `cat` / `sed` / `head`: plugin guides and templates, and project
  files. Reads of the plugin's own docs then need no permission prompt in any mode.
- **Plain words** in everything you write and say; explain each term the first time.
- **Save usage limits:** delegate heavy reading to the explorer; give helpers only what they need
  (the context manifest); read a helper's verdict, and its full report only on a FAIL; compact only at
  breakpoints (after the approval, between tasks), never in the middle of a task.

## 1. Intent and lane
Interview the user until goal, users, why, scope, out-of-scope and constraints are clear, **and** every
decision the build will need: odd cases, UI placement, test data, how the user will check the result.
Then pick the lane and give a one-line reason:

| Lane | When | What is written |
|---|---|---|
| **tiny** | a few files, nothing in `verification.highRiskAreas`, no public input | a 2–3 line restatement, no spec or plan files |
| **standard** | everything else that isn't high-risk | short `spec.md` + `rubric.md` + `plan.md`, 1–3 vertical slices |
| **high-risk** | touches `highRiskAreas`, or handles public input (anything a stranger can send: forms, public APIs, uploads, webhooks) | full spec, rubric, plan, plan review, small tasks |

- **Branch** from the main branch: `feat/NNN-short-name` (one branch per feature, never commit to main).
- **Folder** `specs/NNN-short-name/` (next free number), `ledger.md` from the template (`lane` filled in,
  `stage: spec`, `awaiting: none`, approvals `no`), point `specs/ACTIVE` at it, then run `ledger.js start`
  (records files that were already changed, so the verifier ignores them).

## 2. Tiny lane: restatement
Write 2–3 lines: what changes (files), what stays out, how it is checked (the test and the command).
Log it (`log "restatement: …"`) so a fresh session has it, `set awaiting=both`, and show it to the user
with the lane and its reason. The approval is the user's reply (section 4). Then `task T01 status=todo`,
`set stage=build active_task=T01`, and go to section 6. A manifest is optional: without one, the helper
gets a short note and reads what it needs itself.

## 3. Spec and plan (standard, high-risk)
If `specs/baseline/` exists, read the baseline files of the areas this change touches first: they say
what the code does today. The spec **links** to the baseline criteria it changes (section "Baseline it
changes", e.g. "`specs/baseline/auth.md` BR1.2 → replaced by AC1.1") and never copies them; baseline
files are a record and are never edited by a feature.
1. `spec.md` and `rubric.md` from the templates (standard: short). Every requirement gets
   Given/When/Then criteria with ids; every criterion gets evidence in the rubric. **Open questions
   must be empty.**
2. `set stage=plan`; `plan.md` from the template. For UI work, ask the explorer how the pages the new
   element sits next to are laid out (fixed or full-height blocks, overlays) before placing it.
3. **Plan check** (the plan's last section): fill in every line of the template's checklist, plus every
   line of the project's own list in `specs/plan-checklist.md` if it exists (the retro adds to it).
   A line that doesn't apply says why in a few words.
4. **Copied clauses:** every clause copied from an older spec or the baseline is checked against the
   code before the user sees it — one Grep each; write the `file:line` next to it in the plan check.
   A clause that isn't true any more is fixed or dropped.
5. **High-risk only:** one verifier in `mode: plan-review` (report `plan-review.md`) checks spec and plan
   against the code and the plan check. Fix what it finds before the user sees anything.

Then `set awaiting=both` and show spec and plan **together**: a short summary, the file paths, the lane
and its reason, and how to approve.

## 4. The one approval
Tell the user: reply starting with "yes", "ok" or "approve" to approve; anything you add after it is a
note you will apply. The hook records it (`✅ Spec and plan approved`) — never write approval values
yourself. If the hook passes on notes ("User notes to apply …"), apply them while building. A note that
changes a requirement or the lane is a spec change: handle it as a spec contradiction (section 6).
Approved spec, rubric and plan are locked.

**After `revoke`** (at any stage) the hook clears both approvals and sets `awaiting: both`. Stop starting
helpers, tell the user which tasks are verified, and ask what should change. Change it (nothing to
change, e.g. the user was trying it out → change nothing), show what changed, and the user's next "yes"
approves again. Nothing is built until then.

## 5. Tasks (standard, high-risk)
`set stage=tasks`. Write `tasks.md`: **standard** 1–3 vertical slices (each a working piece end to end,
e.g. data → API → screen), **high-risk** small tasks; dependency order, files, criteria, check command
with expected result. `Parallel: yes` only when the settings say `parallel: true` and the task shares no
file with another open task. One manifest per task (`manifests/T01.json`): the spec, rubric, plan parts
and source files that helper needs, nothing more; `manifests/T00.json` for runs over the whole feature.
`task T01 status=todo` per task, then `set stage=build`.

## 6. Build — autonomous
Start every helper brief with `hmds-task: <feature>/<task>` (`T00` = the whole feature). The hooks
paste the manifest and fill in the tier's model; name a model only to escalate on purpose. Log each
helper's agent id (`log "T01 implementer agent <id>"`), so it can be resumed later.

**Before any check that touches data** (a local service, the seed command, a browser on the running
app), run `node "${CLAUDE_PLUGIN_ROOT}/scripts/env-check.js"`. Any non-zero exit → stop and show the user
its output (1 = production, 2 = the check failed, 3 = not set up). Say this in every brief that may
touch data, so helpers run it too.

1. **Tests first.** Standard and high-risk: **one** test author run (`T00`) writes all acceptance tests
   of the feature (report `tests.md`); they must fail for the right reason, and it lists each test file
   it wrote with a SHA-256 fingerprint, which the verifier checks. Tiny: a short test author run writes
   the test the restatement names (`T01-tests.md`): hooks let only the test author write test paths.
2. **Build each task** with a fresh implementer: the task row (tiny: the restatement), the plan check,
   the `base` commit. It runs the lane checklist and the project's checks itself before handing over
   and lists honestly what it did not check (`<task>-impl.md`). Then `task <id> status=verifying`.
   Standard and tiny: **one commit** per task now; high-risk: after its PASS.
3. **Verify.**
   - **Tiny and standard:** after the last task, `set stage=validate` and start **one** verifier,
     `mode: feature`, round 1, `base` = the commit before the feature (report `verify-1.md`).
   - **High-risk:** per task, one verifier `mode: task` (`<task>-verify-<n>.md`); if the task changed
     files in `highRiskAreas`, also one per active lens, `mode: lens:<name>`; the task passes only if
     **all** of them pass. After the last task: `set stage=validate`, one verifier `mode: convergence`
     over the whole feature (`convergence.md`).
   - Give each verifier the lane, so it keeps to that lane's browser budget
     (`verification.browserBudget`).
4. **FAIL → fix in one pass.** Resume the **original** implementer (it keeps its context) with the
   verifier's report: it fixes **all** findings at once, re-runs the checks (`<task>-fix-<n>.md`).
   If it can't be resumed (new session), start a fresh one with its earlier reports. A test typo or type
   error goes to the test author, resumed: it may fix those, never what a test checks, and lists the new
   fingerprints. Then the verifier's next round re-checks **only the changed lines** plus a short
   regression (the test suite once). One commit per fix round.
5. **Cap.** After `fixLoop.maxRounds` failed rounds (default 2): stop and ask the user, with the reports
   as evidence, and offer the `retro` skill's **break-loop analysis** (why the rounds didn't solve it)
   before deciding how to go on.
6. **PASS** → `task <id> status=verified round=<n> report=<path>`, and (when `metrics` is on) one
   `metrics` line per task: helper runs (resumes count), minutes from first helper start to verified,
   tokens (the helpers' totals the Agent tool reports), prompts (permission prompts and questions the
   user answered). Feature-wide runs count under `T00`.

**Disagreements.** An implementer says a test is wrong → check it yourself; a real test mistake goes
back to the test author with the evidence. **Spec contradiction** (a criterion is wrong, missing or
contradicts another — from any helper) → stop, explain it to the user with evidence and the proposed
change; the user types `revoke`, you change spec / rubric / plan (copied-clause check again), and one
"yes" approves again. Never work around a locked file.

## 7. Final check and hand-over
Your own **lean final check**: read the verdicts, run the full test suite once, confirm every acceptance
criterion (tiny: the restated check) has evidence. Write `reports/final-check.md`: per criterion →
evidence; test run result; anything open; and the **manual-review checklist**: exact steps to try it,
test data the checks left behind (and how to remove it), and the go-live steps from the plan's
operator section. `set stage=review` and say "ready for your review" with that checklist.

## 8. Review
Ask the user to check the result (`ship.manualReview`: local or staging). Wait for a clear yes
("checked, OK to ship"). Problems → back to build (bug) or spec (wrong requirement). A bug found here
**got past the verifier**: offer the `retro` skill's break-loop analysis once it is fixed. The same goes
for a bug found after shipping or by a later feature.

## 9. Ship
Tell the user first that merging into the main branch may ask for permission once (the plugin's safety
copy asks for merges into main/master, and so may the user's own safety rules); that is expected, not an
error. The "done" record is always committed on a branch,
never directly on the main branch, so a fresh session can continue from the files.

**Without `ship.deploy`:** on the feature branch, `set stage=done active_task=none`, log it, clear
`specs/ACTIVE`, commit (`docs(specs): mark <feature> done`); then merge as
`git.merge` says (`local`: fast-forward into the main branch; `pr`: open a pull request — leaving the
machine always needs the user's permission).

**With `ship.deploy`:** the shipper writes its report into the active feature, so the feature stays
active until it has run:
1. On the feature branch: `set stage=ship`, commit; merge as `git.merge` says. (`pr`: wait until the
   user says the pull request is merged, then update the local main branch.)
2. Start the `shipper` from the main branch. A failed ship → report with evidence and ask; the feature
   stays at `ship` until the user decides.
3. Record done on a short branch: create `chore/<feature>-done` from the main branch, set `stage: done`,
   `active_task: none` (script), log it, clear `specs/ACTIVE`, commit the ledger and the shipper's
   report, and merge it as in step 1.

Commits: Conventional Commits (`type(scope): summary`), body names the feature and task; no AI
attribution lines.

## 10. Done
Report to the user (done · how it was checked · what's left · next step), and offer the `retro` skill
(it starts with the break-loop analysis if a task hit the round cap or a bug got past the verifier).
