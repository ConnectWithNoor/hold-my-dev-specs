# Plan — NNN-short-name

Spec: [spec.md](spec.md). The plan says **how**; it never changes what the spec asks for. The user
approves spec and plan together, so keep it short.

## Approach
The technical idea in a few sentences, and why this way (alternatives briefly, if any).

## Changes
| Area / file | What changes | Requirement |
|---|---|---|
| … | … | R1 |

## Interfaces and data
New or changed functions, endpoints, data shapes: names and inputs/outputs only.

## Test seams
Where the acceptance tests attach (e.g. public function, HTTP endpoint, UI flow), per requirement.

## Risks
What could go wrong and how the plan handles it. High-risk areas from the project settings are named here.

## Operator and go-live
Written first, the only place for it: what someone must do to run or ship this (settings, data,
order of steps). Only what the repo can prove (commands, settings, names that exist); "none" if nothing.

## Ship and check
How the user checks it (`local` / `staging`), how it ships, what to watch afterwards.

## Plan check
Filled in before the approval; builders and the verifier work from it. Each line: what this change does
about it, or "n/a — why". Add every line of the project's own list (`specs/plan-checklist.md`) too.
- [ ] **Inputs** — every input: missing · wrong type · blank · too long · hostile · duplicated → what happens.
- [ ] **Outside replies** — every call to another service: what counts as success (the expected field is
      there, not just "no error"), what is logged, what is bounded (time, size, retries).
- [ ] **Logs** — every new or changed log line: does it leak personal data or secrets? Can it mislead?
- [ ] **Docs** — the fact this change alters; all docs searched for the fact **and** for the page / link
      words; the files to update.
- [ ] **Operator advice** — matches the "Operator and go-live" section, nothing the repo can't prove.
- [ ] **UI odd answers** — slow, empty, not JSON, wrong shape, success without the expected field,
      double click.
- [ ] **Async state** — one state holder, one updater, stale answers ignored.
- [ ] **Layout** — the pages the new element sits next to (fixed or full-height blocks, overlays), read
      in the code, not guessed.
- [ ] **Copied clauses** — every clause copied from an older spec or the baseline, checked against the
      code (one grep each): `clause → file:line`.
- [ ] **Test data** — what the checks leave behind, and how to remove it.
