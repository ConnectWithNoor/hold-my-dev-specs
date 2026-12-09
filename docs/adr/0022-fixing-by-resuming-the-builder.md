# ADR-0022 — Fixing: the same builder fixes all findings at once, at most 2 rounds

**Status:** Accepted (2026-12-09)

## Context
In v0.1 a failed check started a **fresh** implementer (one with an empty memory) and then all the
checkers again. Every fresh fixer brought new findings of its own; doc findings arrived one sentence
per round; one verifier held a finding back for a later round. Each round cost a whole chain of helper
runs, and up to 3 rounds were allowed.

## Decision
- **The verifier lists all findings at once**, in its first round.
- **The original builder is resumed** (it keeps what it learned while building) and fixes **all**
  findings in one pass, then runs the checks again. Only if it can't be resumed (for example in a new
  session) does a fresh one start, with the earlier reports.
- **Narrow re-check:** the next verifier round checks only the changed lines plus a short regression
  run (the test suite once), not everything again.
- **Cap: 2 failed rounds** (setting `fixLoop.maxRounds`, default 2). Then the agent stops and asks the
  user, with the reports as evidence, and offers the retro's break-loop analysis
  ([ADR-0012](0012-retro-and-break-loop.md)).

## Consequences
- A fix round costs one resumed builder and one narrow check instead of a full chain.
- A resumed builder may repeat its own blind spot; the verifier stays independent, and the cap stops a
  loop early.
- Changes the fix-loop part of [ADR-0007](0007-verifier-integrity.md), the "fresh fixer" role in
  [ADR-0002](0002-master-and-helper-agents.md), and the cap that triggers the break-loop analysis in
  ADR-0012.

**Replaces internal records:** none (first recorded here).
