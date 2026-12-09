# ADR-0017 — The safety copy asks only for actions that are hard to undo or leave the machine

**Status:** Accepted (2026-12-09)

## Context
In real use of v0.1 (one project, 3 main sessions and 142 helper runs) the user answered **71
permission prompts**, even with permissions bypassed: the prompts came from the safety rules, which ask
whatever the permission mode is. Most of them protected nothing:

| Cause | Prompts |
|---|---|
| The verifier's read-only `git -C <repo> diff … -- .claude/settings.json` | 32 |
| `rm` of scratchpad files, `specs/ACTIVE`, a screenshot | 7 |
| `curl` sending data to `localhost` (local API checks) | 5 |
| `git stash`, `git checkout -- <file>` | 3 |
| Read-only commands that only name Claude's settings files | a few |
| Package installs, push, merges into `main` | 6 (real decisions) |

The 32 came from a bug: the Claude configuration check let `git diff` through only when `diff` came
right after `git`, so `git -C <path> diff` asked. The same blind spot meant `git -C <path> reset --hard`,
`stash drop` and `checkout -- <file>` did **not** ask, and the main-branch checks looked at the wrong
folder. The user's target is an agent that works by itself and asks only where a decision is really
theirs (decision of 2026-12-09).

## Decision
- **Still ask:** anything that leaves the machine (push, pull requests, deploys, publishing, data sent
  to another host, email), package installs, commits and merges on `main` / `master`, deletes outside the
  project, changes to Claude settings (user and project `.claude/`), git actions that can't be undone
  (`reset --hard`, `clean -f`, `stash drop` / `clear`, branch delete, history rewrites, a checkout or
  restore of `.`, a pattern or the whole tree).
- **No longer ask** (local and recoverable), when the current branch of the project (the git root of the
  working folder) is not `main` / `master`:
  - `rm` of files or folders inside the project, but not the project folder itself, `.git`, or a bare
    `*` at its top; not when the command changes folder first (`cd`), or a target is a variable, a
    substitution or a brace list;
  - `git stash` (save, push, apply, pop, list, show), `git checkout -- <file>`, `git checkout <path>`,
    `git restore <file>`.
- **No longer ask, on any branch:** `rm` inside Claude's scratchpad (its per-user temporary folder); `curl`
  when every address is `localhost`, `127.0.0.1`, `0.0.0.0` or `[::1]` (a proxy, `--resolve`,
  `--connect-to` or a config file still asks); read-only commands (`ls`, `cat`, `head`, `tail`, `grep`,
  `rg`, `wc`, `stat`, `diff`, `find` without `-delete` / `-exec`, git read subcommands) that only name
  Claude configuration files. A redirection, `tee`, `sed -i`, `cp`, `mv`, `rm` or an editor still asks.
- **git's global options are seen through** (`-C <dir>`, `-c key=value`, `--no-pager`, `--git-dir`,
  `--work-tree`): every git check reads the real subcommand, and the main-branch and secret checks also
  look inside each `-C` folder.
- **Unchanged:** every "Never do" rule (secrets, deleting `/`, `~` or outside the project recursively,
  disk tools, force-pushing `main` / `master`, piping a download into a shell).
- The author's personal safety hook gets the identical change, so both keep deciding the same way
  ([ADR-0010](0010-optional-safety-copy.md)).

## Consequences
- About 10 of the 71 prompts would remain, all real decisions.
- On a feature branch an agent can now delete project files and throw away uncommitted changes to single
  files without asking. Committed work stays safe in git; uncommitted changes to those files are lost.
- On `main` / `master`, `git stash` and `git stash pop` now ask too (they did not before).
- More rules depend on the current branch, so each check runs a few quick git commands.

**Replaces internal records:** none (first recorded here).
