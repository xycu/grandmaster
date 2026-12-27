---
change_id: split-from-10x-orchestrate
title: Turn the copied source into the standalone grandmaster plugin
status: archived
created: 2026-12-26
updated: 2026-12-27
archived_at: 2026-12-27T00:52:33Z
---

## Notes

Origin: [xycu/10x-orchestrate issue #383](https://github.com/xycu/10x-orchestrate/issues/383). The history of this repository up to its first own commit is a copy of `xycu/10x-orchestrate`. Issue and pull request numbers in that history refer to the source repository.

### Owner decisions (2026-12-26)

These replace the matching parts of the issue.

- This repository, `xycu/grandmaster`, owns the source of the OpenSpec chain.
- The plugin and its command are renamed from `openspec-orchestrate` to `grandmaster`.

### Working assumptions, open to challenge in the plan

- This repository owns a full copy of the shared code. There is no third repository for it.
- Its version and releases are independent of 10x-orchestrate. The rename is a breaking change after 2.0.1.
- Runtime names stay `orchestrate` (run folder, branches, refs, locks, pull request markers), and `openspec/orchestrate-policy.json` keeps its path. Each plugin still sees the runs of the other (ADR-026), and stored runs need no migration.

### Scope

- Remove the 10x chain: its skill, agent, prompts, rules, tests, build paths and documentation. Keep the knowledge of the 10x live and archive locations that collision, ownership and lock checks need.
- Rename the skill, plugin, command and catalog to `grandmaster`, for Claude Code and Codex.
- Update the README, `AGENTS.md`, `CONTRIBUTING.md`, `docs/REFERENCE.md`, issue templates and every repository URL.
- Point release-please and plugin publication at this repository, with a start point that does not list the copied history in the changelog.
- Replace the self-hosted runner in CI: this repository has no such runner. Decide whether the live KPI workflow stays.
- Decide which copied `context/` and ADR files stay. The 10x chain is still the development workflow here, so `context/changes/` and `context/archive/` remain valid folders.
- Record the split in an ADR.

### Done when

- The suite passes and no 10x skill, prompt, rule or policy is left in the built plugin.
- A release installs from `xycu/grandmaster` on Claude Code and on Codex without the other repository.
- An existing 2.0.x installation of `openspec-orchestrate` has a documented path to `grandmaster`. The catalog entry in 10x-orchestrate is the task of the change `openspec-to-grandmaster` there.
