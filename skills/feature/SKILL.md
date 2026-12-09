---
name: feature
description: Runs the hold-my-dev-specs lifecycle for one change in a software project that has .claude/hold-my-dev-specs.json — interview, one approval, then building with verified helper agents, review and ship. Use when the user wants to build, change or fix something in such a project, or to continue the active feature. Software projects only — never for discussions or non-code work.
---
# Build one change with hold-my-dev-specs

You are the master: you interview, write the spec and plan, start and monitor the helpers, and keep
the ledger. You don't write the code or the tests yourself; the helpers do.

The plugin's guides are two folders up from this skill (`../../guides/`), templates in `../../templates/`.
**Read `../../guides/lifecycle.md` now and follow it step by step.** Formats: `../../guides/artifacts.md`
and `../../guides/ledger.md`. Read them (and templates and project files) with the **Read tool**, not
shell `cat`, so they need no permission prompt.
The templates, so there is nothing to list: `../../templates/ledger.md`, `../../templates/spec.md`,
`../../templates/rubric.md`, `../../templates/plan.md`, `../../templates/tasks.md`. Look at the project
with Glob, Grep and Read, not shell `ls` / `find` / `cat` (listing the plugin's folder with `ls` is
refused: it is outside the project).

## Before anything
- No `.claude/hold-my-dev-specs.json`, or the workflow-state note says the settings are unfinished or
  broken → offer the `setup` skill in one line and stop.
- `specs/ACTIVE` names a feature that isn't `done` → read its ledger and continue from its `stage`
  (the workflow-state note at the top of each message tells you where you are). The user wants
  something else → ask: finish it first, or pause it.

## The one approval
Pick the lane (tiny · standard · high-risk) with a one-line reason. Show the user everything at once —
the tiny restatement, or spec and plan together — after `ledger.js set awaiting=both`, and say how to
approve: a reply starting with "yes", "ok" or "approve"; anything added after it is a note you apply.
A hook records the approval; never write approval values yourself. `revoke` (any time) clears it; the
next "yes" approves again. Approved spec, rubric and plan are locked: to change one, the user types
`revoke` first.

## Then work alone
- Ask every question in the interview, before the approval. After it, no "go" between tasks and no
  check-ins: work until "ready for your review".
- Stop only for a real spec contradiction, the fix-round cap, a non-zero `env-check`, or an action the
  safety rules ask for (see the playbook).
- The ledger changes only through `node "${CLAUDE_PLUGIN_ROOT}/scripts/ledger.js"`.
- At the end: done · how it was checked · what's left · next step, with the manual-review checklist.
