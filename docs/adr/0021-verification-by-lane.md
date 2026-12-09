# ADR-0021 — Problems caught before the code, and checks sized by lane

**Status:** Accepted (2026-12-09)

## Context
In v0.1 verifiers took 60–79 % of all tokens. For each task three checkers (task verifier, security and
silent-failure reviewers) ran the same tests again, the task verifier mostly found what the reviewer
found too, and browser checks had no time limit. The reviewers' real findings were the same kinds every
time (odd input, unlimited outside text, misleading logs, a failure reported as success, untrue docs);
once those were written into the briefs up front, code findings mostly stopped. The user's target: pass
in the first round (decision of 2026-12-09).

## Decision
- **Plan check before the approval.** The plan template ends with a checklist (inputs, replies from
  outside services, logs, docs, advice for whoever runs it, odd answers in the UI, things happening at
  the same time, the layout of the pages next to a new element). The retro can add lines per project.
  Every clause copied from an older spec is checked against the code (one search each). For UI work the
  agent first finds out how the surrounding pages are laid out.
- **Tests first, written once.** Standard and high-risk: **one** test-author run writes all acceptance
  tests of the feature before any code. Tiny: a short test-author run writes the one test. The tests
  must fail for the right reason first.
- **The builder never touches test files.** The hook guard stays strict in every lane (decision of
  2026-12-09). A typo or type error in a test goes back to the **resumed** test author, which may fix
  that kind of mistake but never what a test checks, and lists new fingerprints.
- **The builder checks itself** against the plan check and runs the project's checks before handing
  over, and says honestly what it didn't check.
- **Verification by lane:**
  - **Tiny and standard:** one verifier for the whole feature at the end. It applies all the reviewer
    lenses as one checklist, runs the checks once, and lists all findings at once.
  - **High-risk:** a reviewer checks the plan before the user sees it; per task one verifier, plus one
    specialist reviewer per lens (security, silent failure) when the task touches a high-risk area; one
    whole-feature check at the end.
  - Browser checks have a time and call budget by lane (settings `verification.browserBudget`; suggested
    tiny 5 min / 20 calls, standard 15 / 60, high-risk 25 / 100).
- **Kept from [ADR-0007](0007-verifier-integrity.md):** changed-file and fingerprint checks, evidence
  for every criterion, computed scores, a read-only verifier.

## Consequences
- Far fewer verifier runs in the tiny and standard lanes; the specialist reviewers run only where the
  risk is.
- A whole-feature verifier finds problems later than a per-task one; the plan check and the builder's
  own check are there so that there is little left to find.
- The strict test guard costs one short test-author run even for a one-line change. The user chose this
  over letting the builder write tests.

**Replaces internal records:** none (first recorded here).
