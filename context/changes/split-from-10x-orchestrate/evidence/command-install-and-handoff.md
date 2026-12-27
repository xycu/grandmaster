# Install, handoff and rollback checks of v3.0.0 (rows 3.2 and 3.3)

Run on 2026-12-27 on macOS with Claude Code 2.1.352, Codex 0.180.0, Node 24.19.0 and OpenSpec 2.0.0. The plugins came from the public catalogs. The projects were disposable: a small `greet.mjs` CLI with a test, set up by the README steps, with `isolation.require: false` as the plan allows.

## 3.2 Clean install and a small change

| Check | Claude Code | Codex |
| --- | --- | --- |
| `grandmaster@grandmaster` installed into an empty profile | 3.0.0 | 3.0.0 |
| Installed files against the `plugins` branch (`diff -r`) | identical | identical |
| Skill found by a fresh session | `grandmaster:grandmaster` | `grandmaster:grandmaster` |
| `add-help --rigor lean` through the released entry point | `done`, verify PASS, 0 critical, 0 warnings | `done`, verify PASS, 0 critical, 0 warnings |
| `meta.json` provenance | plugin 3.0.0, chain `openspec` | plugin 3.0.0, chain `openspec` |
| Separate check of `--help` and the project tests | works, 5 of 5 pass | works, 7 of 7 pass |

## 3.3 Handoff from 2.0.1 and rollback

Each project had a customized 2.0.x policy: `@openspec-orchestrate/prompts/os-apply.md` and `archive.haltOnManualPending`, and on Claude Code also a restricted `os-verify` mapping to `openspec-orchestrate:step`.

| Check | Claude Code | Codex |
| --- | --- | --- |
| Completed run made by `openspec-orchestrate` 2.0.1 | `done`, PASS, archived | `done`, PASS, live folder |
| Grandmaster installed alongside | both skills found | both skills found |
| Old run read by the 2.0.1 and 3.0.0 routers | `verify-archive` and `status` identical | `status` and `verify-archive` identical |
| New change `add-shout` on 3.0.0 with the edited policy | `done`, PASS, `os-verify` on `grandmaster:step` | `done`, PASS |
| Only the old plugin uninstalled, old catalog kept | only `grandmaster` found | only `grandmaster` found |
| Rollback: Grandmaster disabled, policy restored, 2.0.1 reinstalled | only `openspec-orchestrate` found | only `openspec-orchestrate` found |
| Old run read again by 2.0.1 | identical | identical |
| Run made by 3.0.0 read by 2.0.1 | same `status` as 3.0.0 | same `status` as 3.0.0 |
| Checksums of the saved history files | unchanged | unchanged |

After the rollback on Codex, `init` of 2.0.1 returned `action: "run"` for a new change. `status` of the archived change halts in both versions with the same text, which names the archive folder. `compare` of the 2.0.1 run against a 3.0.0 run warned `flags-differ` with `chrome`, as ADR-027 describes.

## Limits

- Claude Code change runs used the owner's normal login, `--setting-sources project`, `--strict-mcp-config` and `--plugin-dir` with the files installed in the empty profile. An empty profile has no login.
- The Codex profile was signed in for the change runs. The login also brought in plugins of the OpenAI account, so those runs were probably not in an empty profile. Install and skill discovery of 3.2 ran before the login.
- On Codex the runner cannot start inside the sandbox of the host session. Every run spent one neutral rerun on `os-propose` before it was launched with approval, here through `approvals_reviewer = "auto_review"`.
- The automatic review refused the first 2.0.1 run because the runner sends project contents to OpenAI. It passed after the owner authorized that for the test project. The refused run could not resume (`Step 1 (os-propose) has no result`) and was started again in a fresh copy.
- Isolation was off, so worktree setup, push and pull request creation of the installed plugin were not exercised.
