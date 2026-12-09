# hold-my-dev-specs

A Claude Code plugin for **spec-driven development**. You explain what you want; the AI writes a
**spec** (a short description of what to build and how to check it) and a **plan** for you to approve.
Only then do helper agents build it in small steps, each one tested and checked by an agent that
didn't build it.

**Status:** version 0.2.0. Tested on Linux.

**Contents:** [The method](#the-method) · [The stages and your approval](#the-stages-and-your-approval) ·
[Who controls what](#who-controls-what) · [Best practices it follows](#best-practices-it-follows) ·
[How it compares](#how-it-compares) · [Install](#install) · [Quick start](#quick-start) ·
[Profiles](#profiles) · [Requirements](#requirements) · [Permission prompts to expect](#permission-prompts-to-expect) ·
[Limits](#what-the-protections-can-and-cant-do) · [Go deeper](#go-deeper)

## The method
Every change takes the same path, sized to the change. The **master** (your main Claude session) runs
it and starts **helpers** (separate Claude agents, each with one job and a clean memory) for the
building and the checking.

```mermaid
flowchart LR
    I["Intent: what and why"] --> S["Spec + Plan (tiny: a short restatement)"]
    S -->|you reply: yes| T["Tasks"]
    T --> B["Build: tests first, then code"]
    B --> V["Verify: an independent checker"]
    V -->|fails: the same builder fixes all findings| B
    V -->|passes| R["Manual review: you try it"]
    R -->|you: checked, OK to ship| SH["Ship"]
    SH --> RE["Retro: lessons you approve"]
    V -.->|the spec itself is wrong| S
    R -.->|bug| B
    R -.->|wrong requirement| S
    RE -.->|next change| I
```

- **Intent:** the agent asks everything it needs up front: the goal, who it's for, what's out of scope,
  odd cases, and how you will check the result.
- **Lane:** it picks one of three lanes and tells you why in one line:

  | Lane | For | What you read |
  |---|---|---|
  | **tiny** | a few files, nothing risky | a 2–3 line restatement |
  | **standard** | most changes | a short spec and plan, built in 1–3 working slices |
  | **high-risk** | the project's risky areas, or anything strangers can send in (forms, public APIs, uploads) | a full spec and plan, checked by a reviewer first, built in small tasks |

- **Spec + rubric:** what to build, as numbered checks written as *Given / When / Then* ("Given a
  logged-in user, When they click Log out, Then they see the login page"). The **rubric** is the
  scoring sheet the checker uses later. The **plan** says how to build it and ends with a checklist of
  things that often go wrong (odd input, error messages, logs, docs, page layout).
- **One approval:** you approve the spec and plan together (tiny: the restatement). After that the agent
  works by itself until the result is ready for your review.
- **Build and verify:** a test author writes tests that fail first; a builder makes them pass and
  checks its own work; a verifier that didn't build it checks the result with real evidence. If the
  check fails, the same builder fixes all findings in one go. After 2 failed rounds (the default) the
  agent stops and asks you.
- **Manual review, ship, retro:** you try the result; the agent merges (and deploys, if you set that up);
  a retro proposes lessons, and only the ones you approve are written down.

## The stages and your approval
Each feature has a **ledger** (`specs/<feature>/ledger.md`): its progress record. The agent moves it
from stage to stage; **only your own message** records the approval, through a hook (a small script
Claude Code runs before or after actions).

```mermaid
stateDiagram-v2
    [*] --> spec: intent agreed
    spec --> plan
    plan --> tasks: your yes
    spec --> build: your yes (tiny lane)
    tasks --> build
    build --> validate: all tasks built
    validate --> review: checks pass
    review --> ship: you confirm the check
    review --> build: bug found
    ship --> done
    done --> [*]
    plan --> spec: revoke
    tasks --> spec: revoke
    build --> spec: revoke
    validate --> spec: revoke
    review --> spec: revoke
```

| You reply | When | What happens |
|---|---|---|
| a message starting with `yes`, `ok`, `approve` (also `y`, `approved`, `okay`, `go`, `lgtm`) | the agent asks for your approval | spec and plan are approved, with the time; anything you add after the first word is a note the agent applies |
| `revoke` (the whole message) | any time before shipping | the approval is taken back and building stops; your next "yes" approves again |

You see a confirmation line (`✅ Spec and plan approved 19:20`, plus `— your notes go to Claude` when you
added words). A question (`ok, but what about …?`) or a "not yet" (`ok, wait`) approves nothing; you get
a one-line hint instead. `done` is final: new work on a finished feature is a new feature.

The agent stops after your approval only when it must: the spec turns out to be wrong, the fix-round
limit is reached, the database check says a local service uses production data, or a step needs your
permission (push, merge into the main branch, an install).

## Who controls what
| Stays with you | Automatic |
|---|---|
| The goal, scope and constraints (the agent asks, never guesses) | Picking the lane, writing the spec, rubric, plan and tasks as drafts for you |
| The one approval, in your own words; notes you add | Recording your approval with a timestamp |
| Taking the approval back (`revoke`) | Blocking code changes until you approve |
| Every choice in the project settings (models, paths, commands, how you ship, the database check) | Writing tests, writing code, checking it, fixing failed checks |
| The manual review before shipping | Merging and the deploy command you configured, after your OK |
| Which retro lessons get written down | Keeping the ledger, committing the work in small steps |
| Anything that leaves your machine (push, pull request, deploy): permission prompts | Stopping to ask you after the fix-round limit, when the spec looks wrong, or when the database check fails |

## Best practices it follows
| Practice | How the plugin does it |
|---|---|
| Requirements before code | Spec with Given / When / Then checks (tiny lane: a short restatement); source code is blocked until you approve |
| Tests first | A test author writes tests that must fail for the right reason before any code exists |
| Independent review | A verifier that didn't build the work scores it against the rubric with evidence; risky work also gets security and silent-failure reviewers; it can run on a different model |
| Least privilege (each part gets only the rights it needs) | Each helper may write only its own area: the test author only tests, the implementer only source code, checkers only their reports; nobody but the master touches settings, `.claude/`, `CLAUDE.md` or `.git/` |
| Tamper resistance | Builders can't change tests or quality configs; the test author fingerprints its tests and the verifier checks them |
| Small commits | One branch per feature, one commit per task (and per fix round), Conventional Commits, never a direct commit on the main branch |
| Decision records | The project's lasting decisions live in [docs/adr/](docs/adr/README.md) |
| Secret safety | An optional safety copy blocks reading or committing secrets and asks before risky commands; Claude Code's own deny rules are recommended too |
| Continuous learning | A retro turns evidence into lessons, written only after your yes |
| Explicit configuration | Every project choice is asked at setup and kept in one settings file; nothing is filled in silently |

## How it compares
Several tools bring specs to AI coding. Each claim below comes from that project's own docs, **checked
on 2026-11-24**; follow the links for the current state.

| | What it is | Approvals before code | Tests first | Independent review | Where it is stronger |
|---|---|---|---|---|---|
| **hold-my-dev-specs** (this) | Claude Code plugin | **Enforced by hooks**: code edits blocked until your approval; approved documents locked | Required (a separate test author) | A separate verifier, sized by risk: one for the whole feature, or one per task plus specialist reviewers for risky work | — |
| [Spec Kit](https://github.com/github/spec-kit) (GitHub) | Toolkit for 40+ coding agents: constitution → specify → plan → tasks → implement → converge | Review each result before continuing (guidance); hooks and quality gates come as extensions | Not required | Not described as a separate agent | Works with many agents and switches between them, extensions and presets, offline use, not limited to software |
| [Kiro](https://kiro.dev/docs/specs/) (AWS) | Its own agent (IDE, CLI, web): requirements → design → tasks | A review step per phase; its hooks *can* block tools if you write them | Not described | Requirements analysis before design | A complete product (IDE, CLI, web, mobile), EARS requirements, cloud sessions |
| [Superpowers](https://github.com/obra/superpowers) | Skills plugin for Claude Code and 15 other tools: brainstorm → plan → subagents per task | Sign-off on design and plan (skills; no blocking hook) | Required by its skills | Two-stage review after each task | Broad skill set, git worktrees, the largest community of these |
| [BMAD Method](https://github.com/bmad-code-org/BMAD-METHOD) | Agile method with role agents (analyst, PM, architect, developer…) | You decide at review points (guidance) | Optional (acceptance-test mode) | `code-review` with several independent reviewers | Deep planning and product roles, add-ons for test architecture, game development and creative work |
| [OpenSpec](https://github.com/Fission-AI/OpenSpec) | Lightweight CLI for 30+ tools: propose → apply → verify → archive change folders | "Review the plan before any code is written" (guidance; no rigid gates by design) | Not described | `verify-change` checks code against the spec | Light, tool-agnostic, spec changes tracked over time, built for existing code |

GitHub stars on 2026-11-24 (GitHub API), as a rough size of each community: Superpowers ≈326k, Spec Kit
≈151k, OpenSpec ≈76k, BMAD ≈56k. Kiro isn't a GitHub project.

**In short:** this plugin trades breadth for enforcement. It runs only in Claude Code, is new and has
been tested on Linux only, and its full ceremony costs more usage than a lighter tool (a measured small
feature with version 0.1.0, before the lanes: about $3 at list prices). In return, the approvals, the test protection and the review are
checked by hooks rather than left to the agent's good behaviour.

## Install
In Claude Code (this repository is its own plugin marketplace, named `connectwithnoor`):
```
/plugin marketplace add ConnectWithNoor/hold-my-dev-specs
/plugin install hold-my-dev-specs@connectwithnoor
```
From a local copy instead: `/plugin marketplace add /path/to/hold-my-dev-specs`, then the same install
line. The plugin does nothing in a project until you set it up there.

## Quick start
1. In a software project, say "set up this project for hold-my-dev-specs". Setup asks a few groups of
   questions (models, how strict, which paths, test commands, how you ship, how to check which database
   local services use) and writes `.claude/hold-my-dev-specs.json`.
2. Ask for a change, e.g. "add a command-line tool that prints a greeting". The agent asks about your
   goal and the details it needs, picks a lane, then writes a spec, rubric and plan in `specs/001-…/`
   (tiny lane: a 2–3 line restatement).
3. Read them and reply "yes" (add any notes after it). After that, helpers write the tests, the code and
   the checks by themselves; the agent comes back when the result is ready for your review, or when it
   really needs you.
4. Check the result with the checklist it gives you ("checked, OK to ship"). Afterwards, "what can we
   learn from this feature?" starts a short retro.

## Profiles
How strict the plugin is, chosen at setup (details: [guides/project-config.md](guides/project-config.md)):

| Profile | What it adds |
|---|---|
| `minimal` | approvals, plan gate, builders kept away from tests and protected files |
| `standard` (suggested) | + safety rules, helper briefs with the files they need, a status note on each message |
| `strict` | + format / lint / typecheck **run automatically** after each reply while building (the commands from your settings, outside the permission prompts); protected files locked for the main agent too |

## Requirements
- **Claude Code 2.1.295 or newer.** Older versions can't make a crashing safety check block the
  action, so the plugin's protections wouldn't be reliable.
- **Node.js 22 or newer.** Node.js runs the plugin's small check scripts (hooks). Check it the way the
  hooks see it: `sh -c 'node --version'` (Node loaded only in interactive shells, e.g. by a version
  manager, doesn't count). Without Node, projects that use the plugin block every edit, shell command
  and helper start, on purpose: the checks can't run. Other projects are not affected. To recover,
  install Node, or turn the plugin off with `/plugin`.
- Tested on **Linux only** so far.

## Permission prompts to expect
- **Setup writes into `.claude/`.** Claude Code always asks before changing files there, so setup's
  settings file (and allow rules, if you choose them) each show one prompt.
- **Project commands such as `npm test`** ask every time in `acceptEdits` mode. Setup offers allow
  rules so they run without asking, either shared with the team or just for you. It also warns when a
  builder could change what an allowed command runs (for example `package.json` isn't protected).
- **Merging into the main branch** may ask once: the safety copy asks, and so may your own safety
  rules. That is expected, not an error. Commits may also ask, unless you allow `git commit`.
- **The safety copy asks only for actions that are hard to undo or leave your machine:** push, pull
  requests, deploys, package installs, commits and merges on `main` / `master`, deletes outside the
  project, changes to Claude settings. Local, recoverable work on a feature branch runs without a
  prompt: deleting project or scratchpad files, `git stash`, `git checkout -- <file>`, `curl` to
  `localhost`, and read-only looks at Claude's settings files.

## What the protections can and can't do
The plugin's checks stop careless mistakes, such as a helper editing tests or code changing before you
approved the plan. They are **best-effort, not airtight**:
- A script run inside a shell command can still change files without the checks seeing it.
- File names that a command gets from somewhere else (for example `xargs cat < list.txt`) can't be
  seen by text checks either, and neither can some rarer in-place edits (`awk -i inplace`,
  `find … -exec sed -i …`).
- Helpers can't run `git stash`, `reset --hard`, `merge`, `cherry-pick`, `revert` or change branches,
  but the main agent can; the safety rules ask before the ones that can lose work (on a feature
  branch, `git stash` and `git checkout -- <file>` run without asking).
- An approval is recorded from the message text alone. A prompt that the main agent sends itself (a
  scheduled or repeated prompt) reaches the same check; the ✅ line shows when anything was recorded.
- A Grep over a whole folder can still read secret files; Claude Code's deny rules below are the real
  protection.

A separate review step (the verifier's comparison of all changes) catches what slips through.

**Safety rules.** The plugin also brings a safety copy: it blocks secrets and dangerous commands, and
asks before risky ones. It works only in projects that have `.claude/hold-my-dev-specs.json`, and it
never blocks reading files because of its own error. For secrets, also add Claude Code's built-in deny
rules to your `~/.claude/settings.json`. Claude Code enforces them itself, with no script involved:
```json
{ "permissions": { "deny": ["Read(//**/.env)", "Read(//**/.envrc)", "Read(//**/*.pem)", "Read(//**/*.key)", "Read(~/.ssh/**)", "Read(~/.aws/**)"] } }
```
If you already have your own safety hooks, switch the copy off: add `"HOLD_MY_DEV_SPECS_SAFETY": "off"`
to the `env` section of the same file.

## Go deeper
- [How it works](docs/how-it-works.md): every skill, helper and hook, one feature step by step, and how it
  saves context and usage.
- [Decision records](docs/adr/README.md): why it works the way it does.
- The exact rules: [lifecycle](guides/lifecycle.md), [files and write rights](guides/artifacts.md),
  [ledger](guides/ledger.md), [project settings](guides/project-config.md).
- Test runs and costs: [sample run](docs/research/sample-run.md), [evals](docs/research/s10-evals.md),
  [audit](docs/research/s12-audit.md).
- [Contributing](CONTRIBUTING.md).

## License
[MIT](LICENSE): free to use, change and share; keep the copyright notice.
