Superseded on 2026-12-27: the four rows were proved after the release, see `command-release-v3.0.0.md` and `command-install-and-handoff.md`. The reasons below are from the run.

- 2.4 — the delivery pull request is not published: a read-only `git ls-remote https://github.com/xycu/grandmaster.git` lists only `HEAD` and `refs/heads/main` (c6bc1b5), so there is no run branch, hosted PR CI run or squash title to verify, and this step may not push or call `gh`.
- 2.5 — no release exists: the same listing shows no tag and no `plugins` branch; the first release PR needs the delivery PR merged and owner approval.
- 3.2 — `grandmaster@grandmaster` is not released from xycu/grandmaster (no tag, no `plugins` branch), so it cannot be installed in clean Claude Code and Codex profiles; a local build would not prove the released entry point.
- 3.3 — the documented 2.0.x handoff installs Grandmaster from the unreleased xycu/grandmaster catalog, so the handoff and rollback on both hosts cannot be followed; local compatibility tests do not prove them.
