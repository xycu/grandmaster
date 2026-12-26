<!-- IMPL-REVIEW-REPORT -->
# Implementation Review: Standalone Grandmaster Plugin Implementation Plan

- **Plan**: context/changes/split-from-10x-orchestrate/plan.md
- **Scope**: Full plan
- **Reviewed phases**: 1, 2, 3
- **Date**: 2026-12-27
- **Verdict**: NEEDS ATTENTION
- **Findings**: 0 critical 1 warnings 2 observations

The verdict and the counts describe the code at d1a3b67, before the fixes of this review.

## Verdicts

| Dimension | Verdict |
|-----------|---------|
| Plan Adherence | FAIL |
| Scope Discipline | PASS |
| Safety & Quality | PASS |
| Architecture | PASS |
| Pattern Consistency | PASS |
| Success Criteria | PASS |

## Success criteria

Run on d1a3b67 with Node 24.19.0 and `OPENSPEC_BIN` set to the 2.0.0 CLI.

| Phase | Command | Result |
|-------|---------|--------|
| 1 | the `node --test` command of Phase 1 | 374 passed, 0 failed |
| 2 | the `node --test` command of Phase 2 and `node tools/version-check.mjs` | 109 passed, 0 failed; versions equal at 2.0.1 |
| 3 | the `node --test` command of Phase 3 | 45 passed, 0 failed, 1 skipped (`CLAUDE.md` is absent) |

The Manual rows 2.4, 2.5, 3.2 and 3.3 are open. `evidence/unproven.md` gives the reason for each: nothing is pushed or released yet. No Manual row is ticked without evidence.

## Findings

### F1 — Shared behavior lost its only tests with the retired 10x suite

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Plan Adherence
- **Location**: skills/grandmaster/test/ (`run-lock`, `run-state`, `cost`, `route`, `rule-levels`, `openspec-archive`, `openspec-steps`)
- **Detail**: Phase 1 section 3 asks to keep shared coverage where the retiring skill stores the only assertion. The removal of `skills/10x-orchestrate/test/` dropped such assertions for code that still ships in `shared/scripts/`: the stale-lock takeover in `run-lock.mjs`, the failure and termination boundaries of `writeFileAtomic`, the guards around the pre-archive commit (staged files, detached HEAD, merge, unmerged index, hooks, Git timeout), `estimateCost` and the `compare` cost rows, the `escalation.firstAttempt` drop and its neutral failure, the `rigor.minEffort` floor, `init` flag parsing, signal cleaning, step budgets per level, and the halts on a missing or unreadable rule file. For example, `cost.test.mjs` kept 1 of its 14 cases and the skill's `run-lock.test.mjs` kept 1 test. `skills/grandmaster/test/README.md` still listed the dropped coverage as present.
- **Fix**: Port the lost cases from c6bc1b5 to the OpenSpec fixtures and correct the test index.
  - Strength: The assertions existed and matched the shipped code, so the port restores proof without new behavior.
  - Tradeoff: About 40 seconds more test time across the shards.
  - Confidence: HIGH — every ported case passes on the unchanged runtime, and removing the neutral treatment of a cheap failure makes its new test fail.
  - Blind spot: Cases of the old suite that depended on 10x steps were not ported. They were compared by title and area, not line by line.
- **Decision**: APPLIED in 0262f54

### F2 — The rigor level still reads a phase count that no chain supplies

- **Severity**: 👁️ OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Adherence
- **Location**: shared/scripts/state.mjs:624
- **Detail**: `rigorInputs` reads `complexity.phaseThresholds` and `rigor.fromPhases`. The split removed both keys from `shared/policy.json`, and the OpenSpec `planSummary` always reports no progress, so the branch can never run. Phase 1 section 2 removes 10x-only helper logic.
- **Fix**: Delete the branch and the `plan` parameter that only it used.
- **Decision**: APPLIED in 0262f54

### F3 — `init --chrome` is accepted but has no effect

- **Severity**: 👁️ OBSERVATION
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Plan Adherence
- **Location**: shared/scripts/route.mjs:899
- **Detail**: Only the 10x `manual-verify` step used the flag. The router still validates it, stores `meta.chrome`, shows it in the usage text and records `flags.chrome` in provenance. README and REFERENCE no longer describe it. `archive.haltOnManualPending` and several constant hooks of the chain module are inert in the same way, because an OpenSpec run has no Manual rows.
- **Fix**: Remove the flag and the inert setting in a separate change, or document them as accepted for compatibility.
  - Strength: The command line then lists only options that do something.
  - Tradeoff: `init --chrome` would halt as an unknown flag, and a removed provenance flag shows as a difference when `compare` reads 2.0.x runs.
  - Confidence: MEDIUM — the code paths are clear, but the use of the flag in existing OpenSpec scripts is unknown.
  - Blind spot: Scripts outside this repository that pass `--chrome`.
- **Decision**: PENDING — this stays open because removal breaks accepted command lines and changes comparisons with stored runs. The owner has to decide whether to drop `--chrome` and `archive.haltOnManualPending` in the 3.0.0 release or keep them as inert compatibility inputs.

## Checks after the fixes

Run on the content of 0262f54: the Phase 1 command plus eight more shared files that cover the changed code, 690 passed and 0 failed. The Phase 2 and Phase 3 commands plus `chain-boundary` and `one-chain`, 137 passed, 0 failed and 1 skipped. `node tools/version-check.mjs` reports equal versions at 2.0.1. The complete suite is left to CI.
