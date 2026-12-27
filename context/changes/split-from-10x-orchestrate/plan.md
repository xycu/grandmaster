# Standalone Grandmaster Plugin Implementation Plan

## Overview

Turn the copied repository into the source and release home of Grandmaster, the OpenSpec pipeline for Claude Code and Codex. Remove the executable 10x chain from this repository and publish one Grandmaster plugin from `xycu/grandmaster`. Keep the coordination contract that lets Grandmaster and the independently maintained 10x plugin work in the same project.

## Current State Analysis

The copy inherits a 2.0.1 source tree with two executable chains, two built packages, one catalog, and host identity derived from the installed manifest. The program defaults to 10x in the checkout. OpenSpec run metadata explicitly says `chain: "openspec"`, and the two installations share isolation names, a pending setup record format, and ordered publication locks. The OpenSpec runtime already owns the propose, apply, verify, fix, and optional CLI archive path. [Chain registry](../../../shared/scripts/chains.mjs#L28) · [Run metadata writer](../../../shared/scripts/route.mjs#L1029) · [ADR-026](../../../docs/ADR/ADR-026-shared-core-and-chain-interface.md)

The inherited release workflow promotes a green push to `main` through release-please, then builds and appends the release to `plugins`. Its source catalog URL, package selectors, bootstrap SHA, and CI runner assumptions came from the other repository. The optional live KPI workflow runs on a separate schedule and needs provider credentials and a private 10x toolkit for parts of its matrix. [CI](../../../.github/workflows/ci.yml) · [Release](../../../.github/workflows/release.yml) · [Publication](../../../.github/workflows/publish-plugins.yml) · [KPI workflow](../../../.github/workflows/live-kpi.yml)

## Desired End State

Users install `grandmaster@grandmaster` from `xycu/grandmaster`. Claude Code exposes `/grandmaster`, with `/grandmaster:grandmaster` available when a short name is occupied. Codex exposes the `grandmaster` skill for explicit selection. Both load the same released package with its own scripts, policies, prompts, and rules. Hosted Linux CI runs the remaining suite, and the first independent release is `v3.0.0`.

### Key discoveries

- The CLI default and historical owner are different concepts. Older state without a chain field denotes 10x, while OpenSpec must continue writing its explicit chain value. Publication and setup must still recognize 10x locks and pending records without loading a 10x module. [Router selection](../../../shared/scripts/route.mjs#L847) · [Setup marker validation](../../../shared/scripts/prepare-run.mjs#L285) · [Publication locks](../../../shared/scripts/pr-common.mjs#L98)
- The current plugin namespace drives the guarded Claude agent and hook environment. A dispatched step also carries the identity and guard revision of the installation that launched it. The upgrade belongs between runs. [Plugin identity](../../../shared/scripts/plugin-identity.mjs#L22) · [Dispatch validation](../../../shared/scripts/runner-dispatch.mjs#L43) · [Guard validation](../../../shared/scripts/isolation.mjs#L82)
- Both hosts can consume the existing catalog shape. Codex 0.180.0 recognizes the Claude-compatible catalog and its `git-subdir` source. The built catalog can use a relative package path. [Codex catalog parser](https://github.com/openai/codex/blob/rust-v0.180.0/codex-rs/core-plugins/src/marketplace.rs#L628-L641) · [Codex git-subdir fixture](https://github.com/openai/codex/blob/rust-v0.180.0/codex-rs/core-plugins/src/marketplace_tests.rs#L173-L208) · [Claude marketplace sources](https://code.claude.com/docs/en/plugin-marketplaces.md) · [Claude invocation names](https://code.claude.com/docs/en/skills.md#change-the-command-name)

## Scope boundaries

This change covers Grandmaster source, packages, CI, releases, and adoption instructions in this repository. The catalog transition in `xycu/10x-orchestrate` belongs to `openspec-to-grandmaster` there. The owner handles GitHub settings and release acceptance. The 10x development workflow and its project records remain available to contributors through their own installed tooling. [Owner scope](change.md) · [Development records](../../changes/README.md)

## Implementation Approach

Separate the single executable chain from the two sets of ownership paths. Remove 10x-only runtime code and package the surviving OpenSpec workflow under its final identity. Keep the existing builder, publisher, and release-PR model with one catalog entry and one tagged package. Retire the copied KPI workflow in the same change. Finish with the install and upgrade instructions, current reference and specs, and a split ADR that records compatibility and rollback.

## Critical Implementation Details

Keep the meaning of historical identity independent of the new default. Check live and archived ownership before operating on a change, and preserve the existing distinct outcomes for a foreign live conflict, a foreign archive alone, a local archived run, and an ambiguous setup branch or pending record. Apply the same rule to the normal skill entry point, lower-level commands, and publication locks. [Ownership lesson](../../foundation/lessons.md#check-live-and-archived-folders-of-every-chain-before-choosing-the-owner-of-a-change-name) · [OpenSpec archive cases](../../../skills/openspec-orchestrate/test/openspec-archive.test.mjs#L356)

The first version bump belongs to the release PR. The run publisher derives the squash title from branch commit subjects. It takes `!` only from the highest-ranked type and never edits the title of an open PR, so every `feat` commit of this change uses `feat(split-from-10x-orchestrate)!: …`. The owner checks the release-significant `!` on the delivery PR before squash. A generated release note can link to the virtual previous tag `v2.0.1`; check and correct the comparison link in the first release PR if that tag is absent. Use the bootstrap commit as the comparison base or link directly to the release. [Run PR title derivation](../../../shared/scripts/open-pr.mjs#L414) · [release-please version fallback](https://github.com/googleapis/release-please/blob/v17.6.0/src/manifest.ts#L704-L727) · [Release notes comparison](https://github.com/googleapis/release-please/blob/v17.6.0/src/changelog-notes/default.ts#L55-L63)

## Phase 1: OpenSpec runtime and compatibility

### Overview

Make OpenSpec the only runnable workflow while preserving the data and boundaries that old and sibling installations share.

### Changes Required:

#### 1. Runtime selection and ownership

**Files** `shared/scripts/{chains,route,state,steps,flow,isolation,run-identity,run-claude,run-codex,prepare-run,prepare-run-gates,runner-dispatch,pr-common,open-pr,pr-comment}.mjs` and the surviving chain module.

**Intent** Use the OpenSpec paths by default and remove 10x execution and policy loading. Keep enough information about both chains for safe ownership, worktree setup and publication.

**Contract** Omitted `--chain` and explicit `--chain openspec` select the same path where a selector is supported. Unsupported selectors including `10x` fail before writes. Every new run writes `chain: "openspec"`. Keep `os-*` steps, both live and archive location checks, legacy OpenSpec history and damaged-state diagnostics, shared lock keys and lock order, and support for old pending records. The default report lookup is OpenSpec; explicit archived report paths and explicitly supplied comparison run directories keep their existing behavior.

`DEFAULT_CHAIN` in `chains.mjs` carries several meanings today, so split them instead of changing its value:

- The default selector is `openspec`. It also drives `SKILL_DIR`, the root of `@prompts/…` references.
- The identity list stays `10x` and `openspec`. Locks, pending records, live and archive lookup read it, and only the selectable list loses `10x`.
- Saved data with no `chain` field (`meta.json`, pending invocation) still means `10x`. Every `?? DEFAULT_CHAIN` on stored data uses this legacy value, so a 10x record is never accepted as OpenSpec.
- Code that uses `chainInfo()` to mean "the 10x chain" names `10x` explicitly: `initProblem` in the OpenSpec `chain.mjs` (with a flipped default it would refuse every `init`), and `storedChain` and `resolveChain` in `route.mjs`.
- An omitted `--chain` on a name a 10x run holds halts as `--chain openspec` does today. `resolveChain` currently returns before that check when the flag is absent.

#### 2. Skill, policies and guard

**Files** `.claude-plugin/plugin.json`, `.codex-plugin/plugin.json`, `skills/openspec-orchestrate/` → `skills/grandmaster/`, `skills/10x-orchestrate/`, `agents/`, `shared/{policy.json,codex-policy.json,prompts/,rules/}`, and their router and runner consumers.

**Intent** Ship the OpenSpec skill under the Grandmaster name and remove 10x-only routes, score agent, policies, prompts, rules and helper logic. Keep the existing OpenSpec flow, split provider behavior, safety controls and terminal handoff.

**Contract** Set `name: grandmaster` in the skill and both source manifests. Use manifest-derived `grandmaster:step` and `GRANDMASTER_CLAUDE_*`, and the current names in recovery hints. Resolve shipped prompt references in the renamed directory, using the existing `@prompts/…` form for local or shared prompts where it fits. Keep the project override at `openspec/orchestrate-policy.json` and maintain fail-closed validation of prompt and dispatch configuration. Remove a shared key, helper or template only after checking remaining OpenSpec readers and writers. Routing logic stays in router modules and policy files.

#### 3. Shared regression coverage

**Files** `shared/test/`, `skills/grandmaster/test/`, and the repository guards that directly import the retired implementation.

**Intent** Keep useful shared behavior coverage where the harness currently defaults to 10x or stores the only assertion in the retiring skill. Use fixtures to represent foreign state.

**Contract** Retire tests for removed behavior and any direct 10x implementation imports. Exercise 2.0.x OpenSpec state and old/foreign artifacts as data. Cover isolation and recovery, publication suspension, guard and hook identity, policy layers, OpenSpec verdict/fix/archive, and provider dispatch across the retained CLI and host paths. Update the existing test indexes.

#### 4. Work that moves with the rename and removal

**Files** Phase 2 sections 1 and 2, and the `tools/test/` guards and `AGENTS.md` lines that assert the old paths.

**Intent** Keep the Phase 1 commit green. The builder, version check, catalog and CI guards require `skills/openspec-orchestrate/` and `skills/10x-orchestrate/`, and `tools/live-kpi.mjs` imports the 10x policy.

**Contract** Land Phase 2 sections 1 (catalog and builder) and 2 (hosted CI and KPI retirement) in the Phase 1 commit. A guard that asserts a removed or renamed path changes in that commit, with the `AGENTS.md` sentence it checks. Phase 2 keeps section 3 and the proof for its own Progress rows, and Phase 3 keeps the rest of the documentation.

### Success Criteria:

#### Automated Verification:

- Scratch router and setup tests prove default and explicit OpenSpec routing, unsupported selector refusal, explicit OpenSpec metadata, and OpenSpec propose/apply/verify/archive behavior.
- Compatibility fixtures prove 2.0.x OpenSpec state readability, local archive handling, foreign live refusal and archive-only coexistence, and shared setup and publication lock safety with inert local clients.
- Focused shared and skill tests prove the renamed skill, policy and prompt resolution, host agent and hook identity, guarded dispatch, and terminal handoff.

Run (add any other test file that covers a changed file, with `OPENSPEC_BIN` set to the 2.0.0 CLI): `node --test --test-concurrency=2 skills/grandmaster/test/*.test.mjs shared/test/{old-runs,prepare-run,isolation,run-lock,pr-common,open-pr,pr-comment,plugin-identity,policy-layers,step-guard,claude-runner,codex-runner}.test.mjs`

## Phase 2: Package, CI and release

### Overview

Build one installable package and validate its exact shipped contents on GitHub-hosted CI. Start a repository-owned release line from the split.

### Changes Required:

#### 1. Catalog and builder

**Files** `.claude-plugin/marketplace.json`, `tools/{build-plugins,version-check}.mjs`, and the package and repository contract tests.

**Intent** Give the source checkout and the packaged plugin the same identity and collapse the old two-package assembler.

**Contract** Both plugin manifests and the catalog name Grandmaster. Source catalog entry `grandmaster` points to `https://github.com/xycu/grandmaster.git`, ref `plugins`, path `plugins/grandmaster`; the generated catalog uses `./plugins/grandmaster`. Real files carry the surviving skill and its runtime. Keep Claude hooks and empty Codex hooks. Drop the source catalog's `renames` map (`agent-smith` to `10x-orchestrate`), which points at a plugin this catalog no longer lists. Remove the `/10x-goal-implement` rule from `shared/prompts/advisor.md`, which ships in the package. Keep the paired manifest descriptions and four version fields in lockstep; only the release PR advances the seed version. Preserve `--with-tests` for CI and omit tests from the release build.

#### 2. Hosted CI and KPI retirement

**Files** `.github/workflows/{ci,pr-title,live-kpi}.yml`, `tools/test-shards.mjs`, `tools/test-durations.json`, `tools/live-kpi*.mjs`, `fixtures/live-kpi/`, and the covering guards.

**Intent** Use GitHub-hosted Linux for same-repository and fork PRs and for push CI. Drop the copied paid KPI automation and its exclusively owned tooling, fixtures and tests.

**Contract** Keep `CI` triggers and the separate title lint, scoped permissions, full-SHA action pins, Node 24, and the test job's non-root conditions. CI splits repository tests and tests from the built Grandmaster copy without orphaned or duplicated test files. Built shards run the real pinned OpenSpec 2.0.0 contract using the current isolated npm setup without install scripts. Record actual hosted skip conditions. Delete inspected obsolete files individually, with empty directory removal deepest first.

#### 3. Independent release and publication

**Files** `release-please-config.json`, `.release-please-manifest.json`, `CHANGELOG.md`, `.github/workflows/{release,publish-plugins}.yml`, `tools/publish-plugins.mjs`, and their tests.

**Intent** Keep the green-main release gate and release PR ownership. Give the first Grandmaster release its own changelog and publish from its exact release tag.

**Contract** Set the release-please package name to `grandmaster` and the exclusive `bootstrap-sha` to `c6bc1b55cf36787eeda72ba034fbeb24e8733f41`, the first Grandmaster commit. Start the active changelog with source provenance and a link to the upstream changelog. Keep the 2.0.1 seed until release-please proposes `v3.0.0` in response to the breaking `feat(split-from-10x-orchestrate)!: …` squash commit and the release PR advances the fields. Keep the `vX.Y.Z` tag shape and release-owned version fields. Require the exact tag for first publication and manual retry. Reuse build equality, fast-forward-only append, monotonic version and idempotent retry checks. The `plugins` branch is initialized by the publisher at first release.

### Success Criteria:

#### Automated Verification:

- The local build and version guards prove one Grandmaster package and catalog entry, matching manifests, host-specific hook behavior, regular-file runtime assets, and absence of 10x runtime assets and release test files.
- Workflow and shard guards prove hosted CI, complete test discovery, pinned OpenSpec contract setup, title lint, action pins, and release gating on a successful current main push.
- Local release checks prove the standalone bootstrap boundary and four-field update configuration, and a disposable bare origin proves tagged first publication, idempotent retry, and rejection of changed or older builds.

Run (the surviving files among these): `node --test --test-concurrency=2 tools/test/{build-plugins,version-check,publish-plugins,release-gate,ci-runner,pr-title-workflow,workflow-pins,test-shards,test-durations,repository-files}.test.mjs && node tools/version-check.mjs`

#### Manual Verification:

- After the delivery pull request is published, verify Grandmaster's hosted PR CI is green and its squash title carries the breaking marker.
- Verify the first release PR proposes v3.0.0 with Grandmaster-only notes and valid links, then verify the approved release and matching plugins tree are published from xycu/grandmaster.

## Phase 3: Upgrade guide and repository documentation

### Overview

Give fresh users a self-contained install path and existing OpenSpec users an explicit, reversible upgrade. Bring contributor guidance and current specs into agreement with the standalone runtime.

### Changes Required:

#### 1. Install, upgrade and rollback

**Files** `README.md`, `docs/REFERENCE.md`, and the builder-generated README content.

**Intent** Document install and invocation on both hosts and the switching point for users of 2.0.x.

**Contract** Show `/plugin marketplace add xycu/grandmaster` and `/plugin install grandmaster@grandmaster` for Claude Code. Show `codex plugin marketplace add xycu/grandmaster` and `codex plugin add grandmaster@grandmaster` for Codex. Document the Claude short and qualified commands and the Codex explicit skill entry point. Keep OpenSpec 2.0.0 setup, the project override path and runtime names. Finish active runs with the original release, then install and validate Grandmaster from a fresh session before retiring the old OpenSpec plugin from its actual local catalog and scope. Preserve the old catalog when it still supplies 10x. Explain updates to explicitly customized qualified prompt references or agent names and how to return to the prior plugin if needed.

#### 2. Current contributor and architecture records

**Files** `AGENTS.md`, `CONTRIBUTING.md`, `SECURITY.md`, `LICENSE`, issue and PR templates, `openspec/config.yaml`, active `openspec/specs/`, documentation indexes and the new split ADR.

**Intent** Describe one supported product and record the split without erasing where the source, tests and decisions came from.

**Contract** Update current canonical project links, install examples, active configuration, test paths and publication-report specification. Keep historical links pointing to their actual repository. Retain the license terms and attribution. Record the split in ADR-027 and update the index to mark superseded portions of the split, CI and KPI decisions. Keep existing ADRs, copied foundation assessments and roadmap as indexed historical records, and retain the development context folders, live records, lessons and 10x development override. Keep archive contents read-only. Keep current routing and safety guidance discoverable in the reference after removing executable 10x documentation.

### Success Criteria:

#### Automated Verification:

- Repository and documentation guards prove current install examples, canonical project URLs, active OpenSpec config and specs, test indexes, and safety guidance agree with the standalone package while historical records remain intact.

Run (the surviving files among these): `node --test --test-concurrency=2 tools/test/{repository-files,agents-md-size,agents-md-no-imports,old-names,no-recursive-delete,rule-files,codex-rules}.test.mjs`

#### Manual Verification:

- Install grandmaster@grandmaster from xycu/grandmaster in clean Claude Code and Codex profiles, discover the explicit skill on each host, and drive a small OpenSpec change through the released entry point.
- Follow the documented 2.0.x handoff on both hosts and verify an existing completed OpenSpec run stays readable with its saved history and project policy, then verify rollback to the old plugin in a disposable profile.

## Testing Strategy

### Unit tests

Use covering policy, identity, runner, lock, and guard files in `shared/test/` and the moved skill tests. For repository changes, run the covering guards in `tools/test/`, including `agents-md-size.test.mjs`, `no-recursive-delete.test.mjs`, `workflow-pins.test.mjs`, the skill-loop guards and the version checker where applicable. Use the existing OpenSpec contract fixture with `OPENSPEC_BIN` set to the pinned 2.0.0 CLI for config and parser proof.

### Integration tests

Run the built CLI on an isolated scratch OpenSpec project with and without explicit `--chain openspec`. Require `init` to return a real step and check `status`, archived lookup, and a settled old-run fixture. Exercise setup, locks, compare, and PR handoff with local Git and inert clients. Use the builder and publisher tests to check the release tree against an exact tagged source into a disposable local remote. Run just the covering files locally. Hosted CI owns the complete suite.

### Manual testing steps

1. After orchestrator publication, the owner checks PR CI and squashes with the breaking title. Confirm the green push triggers release-please, check its first release PR and confirm the green release commit produces the tag and install tree. The owner handles any required repository Actions permission.
2. On each host, use a clean profile with only the Grandmaster catalog, commit the documented OpenSpec prerequisites in a disposable project, and record the installed version, skill discovery and run outcome. Use the isolation opt-out for this check when external run publication is unnecessary.
3. In separate disposable profiles with a 2.0.x installation, use a settled run for the upgrade and read-back check. Keep old in-flight attempts on their original installation, and verify switching back with the documented steps.

## Performance Considerations

Keep the current OpenSpec routing and budgets. Remove the retired build matrix and reuse measured test durations for the remaining shards. The split adds no remote service or runtime dependency.

## Migration Notes

Release Grandmaster alongside the old catalog before users retire the old OpenSpec installation. The existing `orchestrate/` directories, branches, worktrees, refs, locks, PR markers, and `chain: "openspec"` records remain the coordination contract. Keep both plugins from executing the same run during handoff. Finish revision-bound pending work on its original installation, then switch sessions and read the same historical data from Grandmaster. Before release, rollback is a source revert. After release, consumers can use the prior installation for recovery and the maintainer issues a forward-fix release, preserving published trees and saved runs.

## Assumptions

- One maintained copy of the router belongs here. The old installation remains available for finishing or recovering 2.0.x work, with no run-state conversion. This follows the owner's scope and the existing revision-bound dispatch contract. [Change](change.md) · [Dispatch validation](../../../shared/scripts/runner-dispatch.mjs#L43)
- The copied paid KPI matrix can retire at this split. It is owner-gated, depends in part on private 10x tooling, and is outside the release dependency graph. Existing historical measurements and provenance remain historical. [KPI workflow](../../../.github/workflows/live-kpi.yml) · [KPI decision](../../../docs/ADR/ADR-025-hosted-live-kpi-runs.md)
- The bootstrap commit and inherited 2.0.1 seed are sufficient for an independent breaking release. The first release tree comes from the tag, with repository Actions permissions and hosted installation proof handled during manual acceptance. [Release conventions](../../../AGENTS.md#releases) · [release-please bootstrap](https://github.com/googleapis/release-please/blob/main/docs/manifest-releaser.md#starting-commit)
- Historical ADR and context records stay accessible in place, preserving their paths and provenance. Current product guidance lives in the README, reference, active specs and split ADR. [Foundation conventions](../../foundation/README.md) · [Owner scope](change.md)

## References

- [Change scope and owner decisions](change.md)
- [Repository constraints](../../../AGENTS.md)
- [Release lifecycle and tag-based publication](../../../docs/ADR/ADR-008-release-packaging-and-semver.md) · [Split and shared runtime names](../../../docs/ADR/ADR-026-shared-core-and-chain-interface.md)
- [OpenSpec behavior and setup](../../../docs/REFERENCE.md#openspec-200-setup-and-upgrade) · [OpenSpec fixtures](../../../skills/openspec-orchestrate/test/README.md)
- [Codex plugin catalogs](https://developers.openai.com/codex/plugins/build.md) · [Claude plugin catalogs](https://code.claude.com/docs/en/plugin-marketplaces.md)

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Keep row titles stable.

### Phase 1: OpenSpec runtime and compatibility

#### Automated

- [x] 1.1 Scratch router and setup tests prove default and explicit OpenSpec routing, unsupported selector refusal, explicit OpenSpec metadata, and OpenSpec propose/apply/verify/archive behavior. — f8009b0
- [x] 1.2 Compatibility fixtures prove 2.0.x OpenSpec state readability, local archive handling, foreign live refusal and archive-only coexistence, and shared setup and publication lock safety with inert local clients. — f8009b0
- [x] 1.3 Focused shared and skill tests prove the renamed skill, policy and prompt resolution, host agent and hook identity, guarded dispatch, and terminal handoff. — f8009b0

### Phase 2: Package, CI and release

#### Automated

- [x] 2.1 The local build and version guards prove one Grandmaster package and catalog entry, matching manifests, host-specific hook behavior, regular-file runtime assets, and absence of 10x runtime assets and release test files. — 74d8d72
- [x] 2.2 Workflow and shard guards prove hosted CI, complete test discovery, pinned OpenSpec contract setup, title lint, action pins, and release gating on a successful current main push. — 74d8d72
- [x] 2.3 Local release checks prove the standalone bootstrap boundary and four-field update configuration, and a disposable bare origin proves tagged first publication, idempotent retry, and rejection of changed or older builds. — 74d8d72

#### Manual

- [x] 2.4 After the delivery pull request is published, verify Grandmaster's hosted PR CI is green and its squash title carries the breaking marker. — evidence: evidence/command-release-v3.0.0.md
- [x] 2.5 Verify the first release PR proposes v3.0.0 with Grandmaster-only notes and valid links, then verify the approved release and matching plugins tree are published from xycu/grandmaster. — evidence: evidence/command-release-v3.0.0.md

### Phase 3: Upgrade guide and repository documentation

#### Automated

- [x] 3.1 Repository and documentation guards prove current install examples, canonical project URLs, active OpenSpec config and specs, test indexes, and safety guidance agree with the standalone package while historical records remain intact. — a9ae811

#### Manual

- [x] 3.2 Install grandmaster@grandmaster from xycu/grandmaster in clean Claude Code and Codex profiles, discover the explicit skill on each host, and drive a small OpenSpec change through the released entry point. — evidence: evidence/command-install-and-handoff.md
- [x] 3.3 Follow the documented 2.0.x handoff on both hosts and verify an existing completed OpenSpec run stays readable with its saved history and project policy, then verify rollback to the old plugin in a disposable profile. — evidence: evidence/command-install-and-handoff.md
