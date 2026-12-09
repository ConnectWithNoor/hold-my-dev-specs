# ADR-0018 — Three lanes by size and risk: tiny, standard, high-risk

**Status:** Accepted (2026-12-09)

## Context
In real use of v0.1 (one project, three features) every change ran the same machine. A change of about
20 lines took 5 helper runs and about 21 minutes; a 7-line change spent 23 minutes in a browser check; a
small feature of about 100 lines became 7 tasks in a row and took more than 3 hours. The "quick lane"
still needed a spec file and its own approval round trip (about 10 minutes before any code). The user's
target: the AI should take a quarter to a third of the time a person would need (decision of 2026-12-09).

## Decision
- Every change gets one of **three lanes**. The agent picks the lane after the interview and gives a
  one-line reason; the user confirms it in the same message that approves the work
  ([ADR-0019](0019-one-approval-in-natural-words.md)).

  | Lane | When | What is written | How it is checked |
  |---|---|---|---|
  | **tiny** | a few files, nothing in the project's high-risk areas, no public input | a 2–3 line restatement (what changes, what stays out, how it is checked), kept in the ledger log; no spec, plan or task files | one test, one verifier check at the end |
  | **standard** | everything else that isn't high-risk | a short spec, rubric and plan; 1–3 **vertical slices** (each a working piece end to end, e.g. data → API → screen) | one verifier for the whole feature at the end |
  | **high-risk** | touches the project's `highRiskAreas`, or handles **public input** (anything a stranger can send: forms, public APIs, uploads, webhooks) | full spec, rubric and plan, a plan review before the user sees it, small tasks | a verifier per task plus the specialist reviewers |

- Side-by-side tasks run only when the project settings allow it (`parallel: true`) and the tasks share
  no file.
- The lane is kept in the ledger header (`lane`). Older ledgers still work: `quick` counts as tiny and
  `full` as high-risk.
- The rest of [ADR-0001](0001-spec-driven-lifecycle.md) stays: intent first, one active feature, one
  branch per feature, the manual review before shipping, the feedback loops.

## Consequences
- Time follows the size of the change: a tiny change needs no documents to read and no extra round trip.
- The agent can pick the wrong lane. The user sees the lane and the reason before approving and can
  change it with a note in the approval message.
- The checks differ by lane ([ADR-0021](0021-verification-by-lane.md)); the hooks still apply the same
  gate in every lane.

**Replaces internal records:** none (first recorded here).
