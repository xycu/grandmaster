# ADR-027 — Standalone Grandmaster

- **Status:** Accepted
- **Date:** 2026-12-27

## Context

The [2.0.1 source](https://github.com/xycu/10x-orchestrate/tree/v2.0.1) built two plugins. The OpenSpec workflow can ship independently, but existing projects can contain data from both installations. The installations also share a namespace for worktrees, branches and publication. Reinterpreting an unlabelled record as OpenSpec could let a new installation claim somebody else's work.

## Decision

Publish one `grandmaster@grandmaster` package from [xycu/grandmaster](https://github.com/xycu/grandmaster) for Claude Code and Codex. Both hosts load `skills/grandmaster` and the same dependency-free shared router. The Claude manifest determines the guarded `grandmaster:step` agent and hook namespace. Codex loads no plugin hooks. The source catalog points to `plugins/grandmaster` on the generated `plugins` branch. Its built catalog uses a relative path. The old catalog and its transition remain upstream.

OpenSpec is the default and only executable chain. Keep `chain: "openspec"`, `openspec/orchestrate-policy.json`, `openspec/changes/<name>/orchestrate/`, `orchestrate/` branches, `.claude/worktrees/orchestrate-<name>/`, `refs/orchestrate/`, setup records, marker text and publication locks. The router recognizes 10x ownership first for lock ordering. A missing chain means legacy 10x. Refuse conflicting live metadata and a same-name live 10x change at initialization. A sibling archive alone leaves a new OpenSpec name available. Retain the development context, lessons and 10x override for separately installed tooling.

Remove `init --chrome` and `archive.haltOnManualPending`. Both served only the Manual rows of the 10x chain and had no effect in an OpenSpec run. `init` halts on the flag as unknown, and a policy file that still sets the key is accepted without effect. Provenance no longer records `flags.chrome`, so `compare` against a 2.0.x run can warn `flags-differ:chrome`. The verdict does not change.

GitHub-hosted Linux CI runs repository checks and the built plugin's tests in separate shards with Node 24, non-root checks and the pinned OpenSpec 2.0.0 contract. Keep full action pins and least privilege. Retire the paid KPI matrix, which depended on private upstream tooling. Historical measurements remain with their original records.

The release-please package is `grandmaster`. Its exclusive bootstrap boundary is `c6bc1b55cf36787eeda72ba034fbeb24e8733f41`. Keep the inherited 2.0.1 seed until the breaking `feat(split-from-10x-orchestrate)!:` squash causes the first release PR to propose v3.0.0. The owner checks that notes cover only Grandmaster work and that comparison links resolve without an inherited local tag. Only the release PR advances the four version fields.

After green CI on the current main push, release automation publishes the matching `vX.Y.Z` release. First publication and manual retries require the exact tag and compare the candidate tree with a fresh build. The publisher initializes `plugins` on first publication. Subsequent versions advance by fast-forward only. Retrying the identical release is safe.

## Consequences and rollback

This supersedes the two-package distribution of ADR-008 Amendment 5 and ADR-026, the runner selection of ADR-020 and the scheduled measurement workflow of ADR-025. Retain the earlier decisions as upstream history.

Use the [2.0.x handoff](../../README.md#moving-from-openspec-20x) between runs. A pending attempt is bound to the identity and guard revision of the installation that dispatched it. Finish or recover it there. Validate the new plugin and read settled history before retiring the old OpenSpec installation. Preserve the old catalog for users of 10x.

Before release, revert the source change if needed. After publication, keep the published trees and saved runs intact and issue a forward fix. Consumers can return to the saved plugin, policy and host settings after settling all active work. Never have two installations drive the same run.

## Alternatives considered

Maintaining a combined catalog here would keep a second distribution of the 10x workflow. Renaming the run directories and refs would require a coordinated migration and complicate recovery. Separate plugin identity and stable run ownership allow a reversible handoff.
