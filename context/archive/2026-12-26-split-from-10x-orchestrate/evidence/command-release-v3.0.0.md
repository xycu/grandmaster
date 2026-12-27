# Release checks of v3.0.0 (rows 2.4 and 2.5)

Run on 2026-12-27 with `gh` and `git` against `xycu/grandmaster`.

## 2.4 Delivery pull request

- [Pull request 1](https://github.com/xycu/grandmaster/pull/1), head `d810863`: all 7 checks passed ([CI run 52027452463](https://github.com/xycu/grandmaster/actions/runs/52027452463)) and GitHub reported it as `CLEAN`.
- Squash subject on `main`, commit `bee0c72`: `feat(split-from-10x-orchestrate)!: Turn the copied source into the standalone grandmaster plugin (#1)`. It carries the breaking marker.

## 2.5 Release pull request, release and published tree

- The repository setting "Allow GitHub Actions to create and approve pull requests" was off. The owner had it turned on before the merge.
- CI on `bee0c72` passed and the [release run 52028028992](https://github.com/xycu/grandmaster/actions/runs/52028028992) opened [pull request 2](https://github.com/xycu/grandmaster/pull/2), `chore(main): release 3.0.0`. Its notes listed only the Grandmaster change. `tools/version-check.mjs` passed on its branch with 3.0.0.
- One link was broken, as the plan expected: `compare/v2.0.1...v3.0.0` returned 404 because this repository has no `v2.0.1` tag. Commit `ea813ee` on the release branch changed the base to the bootstrap commit `c6bc1b5` and removed a second `## Changelog` heading. The pull request description got the same link.
- Merged as `7607795`. [CI run 52028797911](https://github.com/xycu/grandmaster/actions/runs/52028797911) and [release run 52029026737](https://github.com/xycu/grandmaster/actions/runs/52029026737) passed, including `publish-plugins / publish`.
- Tag `v3.0.0` points at `7607795`. The [GitHub Release](https://github.com/xycu/grandmaster/releases/tag/v3.0.0) is neither a draft nor a prerelease. The compare link returns 200.
- Branch `plugins` is at `0281aca`, `chore(plugins): build v3.0.0`, and holds only `plugins/grandmaster`. A fresh `tools/build-plugins.mjs` build from a clone of the tag was identical to it (`diff -r`).
