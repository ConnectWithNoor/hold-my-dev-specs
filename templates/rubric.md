# Rubric — NNN-short-name

Written before building, approved with the spec and plan. The verifier scores against it; builders
never edit it. Pass = every acceptance criterion has evidence **and** the weighted score reaches the
project's `verification.passThreshold`. Evidence that was only read, not run or seen, is marked
"not observed" and doesn't count as met.

## Evidence per acceptance criterion
| Criterion | Evidence needed | Signal |
|---|---|---|
| AC1.1 | test name passes; e.g. screenshot of the error message | code-only · browser · screenshot · logs |

## Scored criteria
Score 1–10 each. Weights add up to 100.

| Criterion | Weight | What a 10 looks like |
|---|---|---|
| Meets the spec | 40 | every criterion met, nothing extra built |
| Code quality | 20 | follows project standards, simple, no dead code |
| Tests | 20 | tests check behaviour, not internals; the plan check's odd cases covered; screens tested by a runner, not only read |
| Error handling | 10 | no swallowed errors, clear failure messages |
| Plan check and lenses | 10 | every plan-check line holds in the code; no findings from the active lenses |

## Signals available for this feature
Which of the project's signals the verifier can actually use here (e.g. browser not available → code-only).
