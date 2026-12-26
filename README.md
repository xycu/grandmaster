# Grandmaster

Grandmaster runs an OpenSpec change from proposal through implementation and verification in Claude Code or Codex. Each step gets a fresh agent. If verification finds critical issues, Grandmaster sends them back for up to two rounds of fixes. You get a run report and, by default, a pull request to review.

## 📦 Install

Already using the previous OpenSpec plugin? [Switch between runs](#moving-from-openspec-20x) before updating. For version 1 see [Upgrading from agent-smith](#upgrading-from-agent-smith).

### Claude Code

```
/plugin marketplace add xycu/grandmaster
/plugin install grandmaster@grandmaster
```

### Codex

```sh
codex plugin marketplace add xycu/grandmaster
codex plugin add grandmaster@grandmaster
```

Use Node.js 24+, Git and a trusted project with authenticated access to each provider you select. For Claude Code, Agent effort requires 2.1.292+, the scoped Bash guard requires 2.1.295+ with hooks enabled and telemetry capture requires 2.1.311+. Check [model requirements](https://code.claude.com/docs/en/model-config) for your aliases. The Codex runner uses the CLI 0.169.0 contract. Codex loads the skill without plugin hooks. [Provider setup and permissions](docs/REFERENCE.md#codex-and-provider-dispatch)

**Publication is on by default.** Isolated runs use a separate Git worktree and branch. At completion or halt, the orchestrator attempts to push the run branch and open a PR for review when it has commits beyond the base. It never merges. Use a `github.com` remote and authenticated `gh`. Review your repository permissions and [step safety limits](docs/REFERENCE.md#step-safety-and-pre-publication-acceptance) before running.

## 🏁 Quick start

Use OpenSpec 2.0.0, Node.js 24+ and `git`. The pipeline needs `openspec-propose`, `openspec-apply-change` and `openspec-verify-change`. The default core profile omits verify. For a new configuration, select the required workflows and tools with the following commands.

```sh
npm install -g @fission-ai/openspec@2.0.0
openspec config set profile custom
openspec config set workflows '["propose","apply","verify"]'
openspec init --tools claude,codex --profile custom
```

Profile commands change global OpenSpec configuration. Before updating an existing selection, inspect `openspec config get profile` and `openspec config get workflows`, then retain every additional workflow you use in the custom array. Scripted fixtures isolate HOME and XDG configuration/data/cache paths.

For an existing project, preserve customized generated instructions in Git and review `openspec update --dry-run` before `openspec update`. Reconcile retained legacy files before removing them individually. Explicit `init --tools claude,codex --profile custom` restores tool selection when all legacy tool files have been removed. Shared skills live in `.agents/skills/`, with relative Claude links in `.claude/skills/`. Commit the shared targets, `.agents/skills/.openspec-target` and Claude links so fresh run worktrees contain them, then confirm skill discovery in a fresh child from the run root. `--archive` also needs the CLI on PATH. [Setup and upgrade details](docs/REFERENCE.md#openspec-200-setup-and-upgrade).

Commit `openspec/config.yaml` and the generated skills before starting. Choose an OpenSpec change name of 1–100 characters using lowercase letters, digits and hyphens, starting with a letter or digit. Use kebab-case and avoid the reserved name `archive`. From the project root, create a change with `openspec new change add-help`.

Open a fresh session in that project. In Claude Code run the following command.

```
/grandmaster add-help "Add a --help option to the CLI"
```

In Codex, explicitly select `grandmaster` from the skill picker and supply the same change name and goal. Check the selected providers before dispatch. Look for `openspec/changes/add-help/orchestrate/report.md` and `verify.md` in the run worktree. The final message identifies the branch, root and publication outcome.

### Claude Code invocation

Start with `/grandmaster <change-name> "goal"`. If the short name is occupied, use `/grandmaster:grandmaster <change-name> "goal"`. Grandmaster sets `disable-model-invocation: true` so requests like `pipeline this change` cannot start a run automatically. [Invocation control](https://code.claude.com/docs/en/skills#control-who-invokes-a-skill)

| Entry point for Grandmaster | Documented behavior |
| --- | --- |
| Direct slash command | Loads the selected skill. |
| Plain-language request | Automatic loading is disabled. |
| `claude -p "/grandmaster <change-name>"` | Expands the user-invoked skill command in print mode. |
| `/loop 5m /grandmaster <change-name>` | A scheduled fire delivers the prompt as plain text with automatic skill expansion disabled. |
| Another skill using the Skill tool | Requires the matching slash command as a separate word in the current user message. |

A matching command at the start of the message invokes the skill directly. A separate command word after prose authorizes Claude to call it through the Skill tool for that message. Integrations need that current-message authorization. [Command placement](https://code.claude.com/docs/en/skills#where-you-write-the-skills-name)

Print mode waits for background work subject to an idle ceiling. The [historical observations](context/archive/2026-11-12-skills-disable-model-invocation/evidence/judgment-manual-invocation-retry.md) concern earlier releases. Live behavior for this release remains unverified pending fresh-host checks. [Background tasks at exit](https://code.claude.com/docs/en/headless#background-tasks-at-exit) · [Scheduled prompts](https://code.claude.com/docs/en/scheduled-tasks#run-a-prompt-repeatedly-with-loop)

## 🎛️ Options

| Flag | Effect |
| --- | --- |
| `--archive` | On a passing verdict with all tasks complete, use the OpenSpec CLI to merge delta specs and archive the change. |
| `--rigor lean\|standard\|thorough` | Set initial rigor. Otherwise the goal determines it. |
| `--provider-mode claude\|codex\|split` | Default to the host provider. Split sends proposal and ordinary apply to the other provider, keeping verification, fixes and archive on the host. Resume on the original host and omit this flag to retain the mode. |
| `--pr-comment` | Authorize posting or updating the run report on the PR. Repeat on each explicit invocation to renew authorization. |

## ⚙️ Configure

Commit project overrides in `openspec/orchestrate-policy.json`. The router merges them over shared defaults and `skills/grandmaster/policy.json`. Arrays replace whole arrays. For a disposable local check, `{ "isolation": { "require": false } }` runs directly in the project and skips branch publication. Apply can still commit code. Omit `--pr-comment` and `--archive` for this check.

### Claude Code subagent depth

This repository permits the orchestrator → step → child layers. Plugin users enable delegation by merging this entry into their project’s `.claude/settings.json`.

```json
{
  "env": {
    "CLAUDE_CODE_MAX_SUBAGENT_SPAWN_DEPTH": "2"
  }
}
```

The cap affects every Claude session in that project, including workflows outside the pipeline. Commit the setting before creating run worktrees, then start a fresh Claude session from the intended project root. Use awaited foreground children with the guarded `step` agent of the plugin. [Subagent depth](docs/REFERENCE.md)

## Observed token coverage

Native Claude reads the current session transcript by default. Missing or ambiguous sessions stop startup unless you set `claudeCapture.require` to `false`. Transcript counts can omit requests. For verified telemetry, use the [capture launcher](docs/REFERENCE.md#accounting-activation-and-rollback). Headless Claude on Codex reports duration only. Codex reconciles invocation records across the step tree. Inspect [coverage](docs/REFERENCE.md#observed-token-accounting) before comparing totals.

## Moving from OpenSpec 2.0.x

This handoff is for users of the `openspec-orchestrate` plugin from the 2.0.x catalog. The OpenSpec CLI stays at 2.0.0. Switch between runs. **Never let both plugins execute the same run.**

1. On each host, record the old plugin version, actual local catalog name, installation scope and profile. Save the original installation or a restorable copy of that exact release, project policy and host settings. Local catalog names can survive earlier upgrades.
2. Finish all active runs, pending dispatches, retries and recovery with the original installation. Wait for children and runners to close. Dispatch identity and guard revision belong to the plugin that launched each attempt.
3. Install Grandmaster alongside it using the commands above. Keep `openspec/orchestrate-policy.json`. If customized, change explicit `@openspec-orchestrate/prompts/…` references to `@prompts/…` or `@grandmaster/prompts/…` and replace `openspec-orchestrate:step` mappings with `grandmaster:step`. Remove `--chrome` from commands, because `init` now halts on it, and drop `archive.haltOnManualPending` from the policy, where it no longer has any effect. Neither did anything in an OpenSpec run. Update automation and commit the reviewed project changes.
4. Start a fresh session on each host. Check the installed version and skill discovery. From the old run root, use Grandmaster's installed `shared/scripts/route.mjs` with plain `status <change-name>` for a completed live change or `verify-archive <change-name>` for a moved one. Compare the saved history, report and effective policy with the originals. Run a small new change in a disposable project before switching real work.
5. After validation, disable or uninstall **only the old OpenSpec plugin** in the recorded local catalog and scope using that host's plugin manager. Keep the old catalog when it still supplies 10x. Restart the host and verify discovery again.

**Rollback.** Settle any Grandmaster attempts with Grandmaster first. Disable it, restore the saved policy and settings and re-enable or reinstall the saved 2.0.x plugin in its original scope. Open a fresh session and repeat the read-only checks before starting work. No run conversion is needed. Leave `chain: "openspec"`, `orchestrate/` state, branches, worktrees, recovery refs, locks and PR markers in place.

## Upgrading from agent-smith

Finish and archive open runs with the last 1.x release. Move applicable OpenSpec settings out of `context/foundation/agent-smith-policy.json` into `openspec/orchestrate-policy.json`, preserve settings used by other tooling, then retire the old file and commit the change. Leave archives intact. See [legacy recovery](docs/REFERENCE.md#upgrading-from-agent-smith).

## 📚 More

- [`docs/REFERENCE.md`](docs/REFERENCE.md) — routing, safety, accounting and recovery.
- [`docs/ADR/`](docs/ADR/) — why it works this way.
- [`CONTRIBUTING.md`](CONTRIBUTING.md) — contributor guide and submission terms.
- [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md) — participation standards and conduct reporting.
- [`AGENTS.md`](AGENTS.md) — repository rules and architectural conventions.
- [`SECURITY.md`](SECURITY.md) — security policy and private reporting process.
- [Releases](https://github.com/xycu/grandmaster/releases) — changelog, [SemVer](https://semver.org) tags `vX.Y.Z`.

## 📄 License

Copyright (c) 2026 Błażej Ksycki. Project-owned code, documentation and other material are licensed under Creative Commons Attribution-NonCommercial-NoDerivatives 4.0 International (CC BY-NC-ND 4.0). You may share unadapted copies for noncommercial purposes with attribution. The license permits producing adaptations for noncommercial purposes, with sharing of adaptations requiring separate permission. Full terms appear in [LICENSE](LICENSE) and the [official license summary](https://creativecommons.org/licenses/by-nc-nd/4.0/).

The additional contribution permission covers noncommercial sharing of project-owned adaptations through forks and pull requests to propose or review contributions to this project. Incoming contribution terms cover the maintainer's revision, incorporation and distribution of future contributions under the project's licensing terms, with contributors retaining ownership. [Contribution permission](CONTRIBUTING.md#contribution-permission) · [Incoming contribution terms](CONTRIBUTING.md#incoming-contribution-terms)

Separately credited third-party material, including bundled OpenSpec skills with MIT notices, retains its own rights and terms. Earlier versions remain governed by the license supplied with them. For permissions beyond CC BY-NC-ND 4.0, contact Błażej Ksycki at [blazej@ksycki.pl](mailto:blazej@ksycki.pl).
