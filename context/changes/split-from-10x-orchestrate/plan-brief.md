# Standalone Grandmaster Plugin — Plan Brief

[Full implementation plan](plan.md)

## What & Why

The OpenSpec pipeline will ship as Grandmaster from `xycu/grandmaster`, with its own source, catalog and releases. This gives people one install path for Claude Code and Codex and leaves 10xDevs to the existing 10x plugin.

## Starting Point

The inherited 2.0.1 source builds both pipelines, publishes to a shared catalog and expects TrueNAS runners for much of CI. The two pipelines already share worktree, lock and run-state conventions. [Change scope](change.md) · [Shared runtime decision](../../../docs/ADR/ADR-026-shared-core-and-chain-interface.md)

## Desired End State

Install `grandmaster@grandmaster` from `xycu/grandmaster`, run `/grandmaster` on Claude Code or explicitly select `grandmaster` in Codex. Both hosts load a self-contained OpenSpec plugin. GitHub-hosted CI tests the built copy and the first independent release is `v3.0.0`.

## Key Decisions Made

| Decision | Choice | Why |
| --- | --- | --- |
| Product identity | One Grandmaster skill, plugin and catalog, with one build for both hosts. | Both hosts understand the existing catalog and source forms. |
| Runtime compatibility | `openspec` is the sole selectable chain. Preserve explicit `chain: "openspec"`, both ownership path sets, and existing `orchestrate` names. Saved data with no `chain` field still means `10x`, separate from the new default. | Older installs and the sibling plugin use the same markers, paths and locks. |
| Upgrade timing | Finish in-flight 2.0.x runs with their original installation. Validate Grandmaster before removing the old OpenSpec plugin. | Pending dispatches record the original identity and guard revision. |
| Release baseline | Start after the first Grandmaster commit, retain the 2.0.1 seed and use a breaking squash title for `v3.0.0`. | This keeps the copied history out of the new changelog and version changes in release-please. |
| CI and KPI | Use GitHub-hosted Linux and retire copied live KPI automation. | This repository lacks the old runner, and the optional KPI matrix has separate credentials and toolkit prerequisites. |
| Project records | Keep copied context and ADRs as historical records. Update the active product docs and record the split in ADR-027. | Existing development artifacts, archive links and implementation history retain their meaning. |

## Scope

**In scope** OpenSpec runtime, removal of 10x runtime assets, host manifests, catalog, package build, CI, release publishing, and install and migration guidance.

**Related work** The source repository owns its own catalog transition. The release owner handles GitHub approvals and the first published installation checks.

## Architecture / Approach

Keep one router and OpenSpec policy and make ownership lookups for both chains independent of executable dispatch. Build regular files under `plugins/grandmaster`. Keep the prior OpenSpec installation available until upgrade checks pass. Recovery uses the previous installation for existing work and a forward-fix release for published Grandmaster builds.

## Phases at a Glance

| Phase | Delivers | Main risk |
| --- | --- | --- |
| 1. OpenSpec runtime and compatibility | A single executable chain with old-run readability and cross-plugin collision protection. | A new CLI default changes how older state is interpreted. |
| 2. Package, CI and release | One reproducible build, hosted CI and a tagged publication path. | The first release includes copied history, wrong catalog links or an incorrect version bump. |
| 3. Upgrade guide and repository documentation | Fresh install, 2.0.x upgrade, rollback and accurate contributor guidance. | Users switch an active run or remove a catalog their 10x installation still uses. |

**Prerequisites** Node.js 24+, Git and OpenSpec 2.0.0 for implementation proof. The owner needs release access and supported Claude Code and Codex profiles for published acceptance.

**Phase boundary** The catalog, builder, CI and KPI work of Phase 2 lands in the Phase 1 commit, because the rename and removal break their guards. Every `feat` commit carries `!` so the run PR title does.

**Estimated effort** Three implementation phases, followed by the owner’s release and installation acceptance.

## Open Risks & Assumptions

- The v2 state format, project policy path and shared runtime names are compatibility requirements. Customized qualified prompt references or agent names need the documented edits. [Upgrade plan](plan.md#phase-3-upgrade-guide-and-repository-documentation)
- The first release PR may generate a compare link against the absent `v2.0.1` tag. The owner checks that link and the breaking squash title during acceptance. [Release plan](plan.md#phase-2-package-ci-and-release)

## Success Criteria (Summary)

- **Automated locally** Focused runtime tests cover the saved OpenSpec format, foreign locks and isolated worktree behavior. Package and workflow guards and a local bare remote prove the one-package build, hosted CI configuration and tagged publication.
- **Manual after publication** Verify hosted PR CI, the first `v3.0.0` release and matching published tree, clean installs on both hosts, and a documented 2.0.x handoff with rollback.

## References

- [Scope and owner decisions](change.md) · [Full plan](plan.md)
- [Release conventions](../../../AGENTS.md#releases) · [Shared runtime names](../../../docs/ADR/ADR-026-shared-core-and-chain-interface.md)
