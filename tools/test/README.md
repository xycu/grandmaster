# Repository tests

CI calls `tools/test-shards.mjs <index>/<total>` for the repository tests in `tools/test/`, in two shards. The `plugins` job adds `--root <folder>` to run a built copy’s shared and skill tests across two Grandmaster shards. Each shard starts its longest files first, runs two files concurrently and reports coverage. The runner schedules a new file with a five-second estimate, but `test-durations.test.mjs` fails until the file has a measured key. The runner imports `isEntryPoint` from the shipped `pr-common.mjs` so its CLI body runs only on direct invocation.

`tools/test-durations.json` stores elapsed seconds from each file's Node 24 `test:summary` in the post-trim timing pass, with process isolation, coverage and two concurrent files. Refresh a weight when its workload changes. To measure a file from the repository root, replace the example path below. The OpenSpec contract test requires OpenSpec 2.0.0 on `PATH` or selected by `OPENSPEC_BIN`.

```sh
GH_LIVE=0 node --experimental-test-coverage - tools/test/agents-md-size.test.mjs <<'NODE'
import { run } from "node:test";
const files = [process.argv[2]];
let seconds;
for await (const { type, data } of run({ files, concurrency: 2, coverage: true })) {
  if (type !== "test:summary") continue;
  if (!data.success) throw new Error(`Tests failed in ${files[0]}`);
  if (data.file) seconds = Math.max(0.1, Math.round(data.duration_ms / 100) / 10);
}
if (!Number.isFinite(seconds)) throw new Error("Missing file timing");
console.log(seconds);
NODE
```

Add the quoted repository-relative path as a key in `tools/test-durations.json` and set its value to the printed number. Keep the keys sorted. When deleting or renaming a file, remove the old key and measure any new path.

| File | Scope |
| --- | --- |
| `agents-md-no-imports.test.mjs` | `AGENTS.md`, and `CLAUDE.md` when present, has no `@path` import outside a code span |
| `both-skills.test.mjs` | Grandmaster prompt and policy isolation, rule provenance, unsupported selectors, damaged state and sibling archives |
| `build-plugins.test.mjs` | Reproducible marketplace builds, generated installation and migration guidance, plugin identities, test inclusion and rejection of invalid output |
| `codex-rules.test.mjs` | `.codex/rules/project.rules` refuses `git push` and every `gh` form by a table checked with an in-test prefix evaluator and, when Codex is installed, with `codex execpolicy check`; no `gh` or `git push` allow remains |
| `publish-plugins.test.mjs` | Exact tags in the source checkout for first publication and retries, version checks and competing updates against a local bare remote |
| `repository-files.test.mjs` | Grandmaster install, handoff, active config and specs, canonical links, indexes, safety, ADRs, settings, marketplace metadata and commit lint |
| `no-recursive-delete.test.mjs` | The repository ban on recursive or forced directory removal and the always-true cleanup rules |
| `rule-files.test.mjs` | Rule forms and placeholder validation for Grandmaster and shared resources |
| `old-names.test.mjs` | The names of version 1 appear only in the listed places, each with a reason; an entry that no longer matches fails (ADR-026, Amendment 4) |
| `chain-boundary.test.mjs` | Runtime import boundaries, executable workflow and ownership order, and the router ban on GitHub publication |
| `plugin-separation.test.mjs` | Grandmaster and a sibling manifest run their hooks side by side for native and headless steps, passive capture and a fake CLI |
| `child-suites-env.test.mjs` | Shared, tool and skill suites run under hostile Git variables and leave the victim repository byte-identical |
| `one-chain.test.mjs` | Built plugin isolation, setup, dispatch, status, selector rejection, sibling name collisions and loading the shared tests |
| `agents-md-size.test.mjs` | `AGENTS.md` stays at or under 12288 bytes; new detail goes into the index files |
| `ci-runner.test.mjs` | Hosted Linux, non-root safeguards, job timeouts, test scratch space, shard counts, OpenSpec CLI pin and retirement of the live workflow |
| `test-durations.test.mjs` | Checks every discovered file has a positive, finite weight and reports the exact keys to add, remove or remeasure |
| `test-shards.test.mjs` | The tests each job selects, duration balancing, deterministic assignments including a new file without a timing, invalid shard arguments, runner order, coverage reporting and failure exit status |
| `commit-lint.test.mjs` | `tools/commit-lint.mjs`: accepted and rejected subjects (no `Merge ` exemption), range mode with a real merge commit, title mode, CLI exit codes |
| `pr-title-workflow.test.mjs` | `.github/workflows/pr-title.yml` as text: the four `types`, no `pull_request_target`, concurrency group by PR number, title passed through `env:`, name not `CI`; `ci.yml` has no `edited` (ADR-008, Amendment 2) |
| `release-gate.test.mjs` | Grandmaster bootstrap, green CI on the current `main` push, CI concurrency, release outputs and tagged publication on hosted runners |
| `version-check.test.mjs` | `tools/version-check.mjs`: four version fields equal and valid SemVer, no `version` in a marketplace plugin entry, exact description equality and invalid/missing description diagnostics |
| `workflow-pins.test.mjs` | `tools/workflow-pins.mjs` and its run on this repository: every remote action is pinned to a 40-hex SHA with a version comment, so a tag reference fails the suite. To bump an action, replace the SHA and the version comment together |
