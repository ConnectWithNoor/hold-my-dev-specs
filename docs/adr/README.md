# Decision records

Each file records one lasting decision about the plugin: the problem, what was decided, and what
follows from it. A replaced record stays here, marked "Superseded by ADR-n", and nothing may rely on it.
The "Replaces internal records" line at the end of each file names the planning notes it was condensed
from. Those notes were not published.

| ADR | Decision |
|---|---|
| [0001](0001-spec-driven-lifecycle.md) | Spec-driven lifecycle with two human approvals |
| [0002](0002-master-and-helper-agents.md) | A master session and a fixed roster of helper agents |
| [0003](0003-model-tiers.md) | Model tiers instead of model names |
| [0004](0004-project-settings-asked-at-setup.md) | One project settings file, every value asked at setup |
| [0005](0005-approval-by-exact-phrase.md) | Approvals are typed phrases recorded by a hook |
| [0006](0006-plan-gate-and-write-rights.md) | Plan gate and fixed write rights per helper |
| [0007](0007-verifier-integrity.md) | An independent verifier that builders can't game |
| [0008](0008-ledger-as-record.md) | The ledger is the one progress record |
| [0009](0009-hook-runtime-and-failure-modes.md) | Hooks: Node built-ins, safe failure per event, inert without settings |
| [0010](0010-optional-safety-copy.md) | An optional safety copy: "Never do" and "Ask first" |
| [0011](0011-context-manifests.md) | Context manifests: helpers get exactly the files they need |
| [0012](0012-retro-and-break-loop.md) | Learning through a retro with user-approved lessons |
| [0013](0013-spec-miner-baseline.md) | A baseline of what existing code does |
| [0014](0014-permission-prompts-and-allow-rules.md) | Fewer permission prompts, without weakening the checks |
| [0015](0015-how-the-plugin-is-tested.md) | How the plugin itself is tested |
| [0016](0016-packaging-and-releases.md) | Packaging, license and releases |
| [0017](0017-ask-only-for-hard-to-undo-actions.md) | The safety copy asks only for actions that are hard to undo or leave the machine |
| [0018](0018-lanes-by-size-and-risk.md) | Three lanes by size and risk: tiny, standard, high-risk |
| [0019](0019-one-approval-in-natural-words.md) | One approval in natural words; extra words become notes |
| [0020](0020-autonomous-after-approval.md) | The agent works alone after the approval, with four reasons to stop |
| [0021](0021-verification-by-lane.md) | Problems caught before the code, and checks sized by lane |
| [0022](0022-fixing-by-resuming-the-builder.md) | Fixing: the same builder fixes all findings at once, at most 2 rounds |
| [0023](0023-ledger-script-and-metrics.md) | The ledger is changed only by a script; one metrics line per task |
| [0024](0024-settings-v2-and-readiness.md) | Settings version 2: readiness asked once at setup, with a database guard |
