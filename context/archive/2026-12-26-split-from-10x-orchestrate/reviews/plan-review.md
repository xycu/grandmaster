<!-- PLAN-REVIEW-REPORT -->
# Plan Review: Standalone Grandmaster Plugin Implementation Plan

- **Plan**: context/changes/split-from-10x-orchestrate/plan.md
- **Mode**: Deep
- **Date**: 2026-12-26
- **Verdict**: REVISE
- **Findings**: 0 critical 2 warnings 3 observations

## Verdicts

| Dimension | Verdict |
|-----------|---------|
| End-State Alignment | PASS |
| Lean Execution | PASS |
| Architectural Fitness | PASS |
| Blind Spots | WARNING |
| Plan Completeness | WARNING |

## Grounding

Paths ✓ (chains, route, prepare-run, pr-common, open-pr, builder, publisher, workflows), symbols ✓ (`DEFAULT_CHAIN`, `storedChain`, `readPending`, `withPublicationLock`, `prTitleFor`, bootstrap commit `c6bc1b5`), brief↔plan ✓, Progress↔Phase ✓. External Codex, Claude and release-please links were not re-checked.

The verdict and counts describe the plan before the fixes below were applied.

## Findings

### F1 — The default chain constant also means "legacy" and "10x"

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Blind Spots
- **Location**: Phase 1 §1 — Runtime selection and ownership
- **Detail**: `DEFAULT_CHAIN = CHAINS[0].id` (`shared/scripts/chains.mjs:35`) is the CLI default, the root of `@prompts/` (`SKILL_DIR`) and the meaning of an absent `chain` field (`meta.chain ?? DEFAULT_CHAIN` in runner-dispatch, prepare-run, run-identity, isolation, state, flow). `skills/openspec-orchestrate/scripts/chain.mjs:43` uses `chainInfo()` as "the 10x chain", so a flipped default makes every `init` halt, and 10x records would read as OpenSpec. `resolveChain` returns before the foreign-10x check when `--chain` is omitted (`route.mjs:872-877`). The plan states the principle but not the split, and its file list omits `isolation`, `flow`, `steps`, `run-claude` and `run-codex`.
- **Fix**: Name the default selector, the identity list and the legacy value separately, and add the missing files.
  - Strength: Keeps foreign-run refusal and old records correct by construction.
  - Tradeoff: More edit sites than changing one constant.
  - Confidence: HIGH — every use was found by grep.
  - Blind spot: None significant.
- **Decision**: APPLIED — Phase 1 §1 (Files and Contract), plan brief "Runtime compatibility".

### F2 — Phase 1 breaks guards that Phase 2 owns

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Plan Completeness
- **Location**: Phase 1 §2 and Phase 2 §1-2
- **Detail**: Phase 1 renames `skills/openspec-orchestrate/` and removes the 10x skill and score agent. `tools/build-plugins.mjs:12-21` still requires both, `version-check.mjs` reads the builder's list, `tools/live-kpi.mjs:5` imports the 10x policy, and `tools/test/ci-runner.test.mjs:179` names the old contract path. Those are Phase 2 work, so Phase 1 cannot be committed green.
- **Fix**: Land Phase 2 sections 1 and 2 in the Phase 1 commit and move broken guard assertions with them; keep Progress rows where they are.
  - Strength: Each commit passes its covering tests.
  - Tradeoff: A large Phase 1 commit.
  - Confidence: HIGH — the imports and paths are in the files named.
  - Blind spot: The full list of broken guard assertions was not run.
- **Decision**: APPLIED — new Phase 1 §4, plan brief "Phase boundary".

### F3 — Automated criteria have no runnable command

- **Severity**: 👀 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Completeness
- **Location**: Success Criteria of all three phases
- **Detail**: Each Automated bullet says what is proven but not which command proves it.
- **Fix**: Add one covering-test command under each phase, outside the bullets.
- **Decision**: APPLIED — Success Criteria of Phases 1, 2 and 3.

### F4 — Two 10x leftovers would ship

- **Severity**: 👀 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: End-State Alignment
- **Location**: Phase 2 §1 — Catalog and builder
- **Detail**: The source catalog keeps `renames: { "agent-smith": "10x-orchestrate" }`, and `shared/prompts/advisor.md:9` has a `/10x-goal-implement` rule. The plan names neither.
- **Fix**: Remove both.
- **Decision**: APPLIED — Phase 2 §1 Contract.

### F5 — Nothing tells the implementer to mark commits as breaking

- **Severity**: 👀 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Blind Spots
- **Location**: Critical Implementation Details
- **Detail**: `prTitleFor` takes `!` only from the highest-ranked subject type (`open-pr.mjs:421`), and `open-pr.mjs` creates a PR but never edits its title. One plain `feat` commit can lose the marker that yields `v3.0.0`.
- **Fix**: Every `feat` commit of this change uses `feat(split-from-10x-orchestrate)!:`.
- **Decision**: APPLIED — Critical Implementation Details, plan brief "Phase boundary".
