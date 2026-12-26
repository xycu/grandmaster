# Foundation Docs

Grandmaster keeps this folder for separately installed 10x development tooling. [Lessons](lessons.md) and its [development policy](orchestrate-policy.json) stay in use. Grandmaster reads its own project override from `openspec/orchestrate-policy.json`.

The following records describe the [upstream project](https://github.com/xycu/10x-orchestrate) at the split. Preserve their original links and measurements.

- [Product requirements](prd.md) and [roadmap](roadmap.md)
- [Discovery notes](shape-notes.md)
- [Health check](health-check.md) and [stack assessment](stack-assessment.md)

For current behavior, see the [Grandmaster reference](../../docs/REFERENCE.md) and [split decision](../../docs/ADR/ADR-027-standalone-grandmaster.md).

## Development conventions

Cross-change living documents that span multiple changes. Each project picks which foundation docs it needs (e.g. product requirements, tech-stack, roadmap, glossary, test-stack). Foundation docs are owned by the skills that read and write them; this README describes the conventions that apply to all of them.

## Update convention

**Edit-in-place.** Foundation docs evolve over the lifetime of the project. When something changes incrementally (a new dependency, a refined product goal, a shifted milestone), edit the existing file. Don't create dated copies.

## Archive convention

When a foundation doc is fully superseded — replaced by a new approach rather than refined — move it to `foundation/archive/YYYY-MM-DD-<doc>.md` and write the replacement at the original path. The archive folder is a historical record; nothing reads from it routinely.

## Anti-pattern

Do **not** put change-scoped docs here. Anything tied to a single change (its plan, its research, its review) belongs under `context/changes/<change-id>/`. Foundation is for what outlives any one change.
