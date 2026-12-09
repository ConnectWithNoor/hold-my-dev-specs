# Spec — NNN-short-name

Standard lane: keep it short — only what the build and the checks need. The user approves it together
with the plan.

## Intent
- **Goal:** what should be possible afterwards, in one or two sentences.
- **For whom:** who uses it.
- **Why:** the problem it solves.

## Scope
- **In:** …
- **Out:** … (said explicitly, so nobody builds it by accident)

## Requirements
Each requirement has an id and at least one acceptance criterion. Every criterion becomes a test.

### R1 — short name
What must be true, in plain words.

- **AC1.1**
  - **Given** the starting situation
  - **When** the action happens
  - **Then** the visible result

## Non-functional requirements
Speed, security, accessibility, limits… each one measurable, with an id (N1, N2…) and how it is checked.

## Baseline it changes
Only if `specs/baseline/` exists: the baseline criteria this feature changes, as links — never copied.
A clause taken from an older spec or the baseline is checked against the code first (plan check).
- `specs/baseline/<area>.md` BR1.2 → replaced by AC1.1 (or: kept as is, extended by R2)

## Constraints and standards
Stack, rules, conventions this work must follow (link to project docs, don't copy them).

## Open questions
Must be empty before asking for the approval: every question belongs in the interview.
