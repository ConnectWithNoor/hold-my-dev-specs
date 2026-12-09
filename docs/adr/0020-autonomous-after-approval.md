# ADR-0020 — The agent works alone after the approval, with four reasons to stop

**Status:** Accepted (2026-12-09)

## Context
In v0.1 the agent asked "go?" before each task, asked questions in the middle of the build, and left
open points for the end. The user answered many prompts even with permissions bypassed. The target
(decision of 2026-12-09): ask everything up front, then let the AI do the work by itself.

## Decision
- **All questions belong in the interview**, before the approval: goal and scope, but also odd cases,
  where things go on screen, test data and how the user will check the result.
- **After the approval the agent works alone** until it says "ready for your review": no "go" between
  tasks, no check-ins. It stops only for:
  1. a real **spec contradiction** (a criterion is wrong, missing, or contradicts another);
  2. the **fix-round cap** ([ADR-0022](0022-fixing-by-resuming-the-builder.md));
  3. a **non-zero result from the environment check** (`scripts/env-check.js`, which says whether local
     services use a production database; [ADR-0024](0024-settings-v2-and-readiness.md));
  4. an **action the safety rules ask for**: anything that leaves the machine, merges into the main
     branch, package installs, production data ([ADR-0017](0017-ask-only-for-hard-to-undo-actions.md)).
- When it stops, it explains why with evidence and a proposal, so the user can decide in one reply.

## Consequences
- The user's time goes into the interview and the manual review, not into waiting for prompts.
- The interview gets a bit longer, because it now covers what used to be asked mid-build.
- Anything the interview missed and the spec doesn't decide becomes a spec contradiction: a real stop,
  not a guess.

**Replaces internal records:** none (first recorded here).
