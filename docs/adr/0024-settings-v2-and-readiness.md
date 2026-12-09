# ADR-0024 — Settings version 2: readiness asked once at setup, with a database guard

**Status:** Accepted (2026-12-09)

## Context
In real use of v0.1 the project wasn't ready for automatic checks: no test runner for the web screens
(so every screen check was a slow browser session), no way for helpers to open staff pages, no sample
data, and a browser tool reported "not installed" although it was. Worst: the user was asked which
database a local service used, answered "the test database", and **the local service then ran against
the live database**. A printed fact would have caught it; an answer from memory didn't.

## Decision
- The settings file gets **`schemaVersion: 2`**. New keys are optional (missing or `null` = the
  default), so version 1 files stay valid. Setup upgrades a version 1 file by asking only the new
  questions. Fields: [guides/project-config.md](../../guides/project-config.md).
- New defaults: `fixLoop.maxRounds` 2 ([ADR-0022](0022-fixing-by-resuming-the-builder.md)), `parallel`
  false, `metrics` true, and a browser budget per lane.
- **Readiness**, asked once at setup (all four):
  1. **Database guard** (`readiness.databaseCheck`): a command that prints which database or environment
     local services use, and a pattern that means production. `scripts/env-check.js` runs it before
     **any** check that touches data (a local service, the seed command, a browser on the running app).
     Any result other than "not production" stops the work and shows the user the output. A missing
     setup also stops.
  2. **Browser tool**: the exact command, saved and tested once.
  3. **Sample data and staff pages**: a seed command, and a saved login state that the user creates
     once, so helpers can open staff pages. **Never a password in a file**; setup checks that the login
     file is git-ignored.
  4. **Web test runner**: setup offers to add one, so screens are tested by a runner instead of a
     browser; installing it asks first.
- The rest of [ADR-0004](0004-project-settings-asked-at-setup.md) stays: one file, every value asked,
  nothing filled in silently.

## Consequences
- Checks that touch data can't silently run against production when the guard is set up; without it
  they stop, which is safer but means setup must be finished first.
- Setup takes a few more minutes once per project.
- Screen checks get faster when a web test runner is added.

**Replaces internal records:** none (first recorded here).
