// Repository-only checks. Built plugins ship the reference, but not contributor and release files.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { ruleProblems } from "../../shared/test/rule-form.mjs";
import { prTitleFor } from "../../shared/scripts/open-pr.mjs";
import { SCRIPT, CHANGE_MD } from "../../shared/test/open-pr-cases.mjs";
import { TYPES, lintSubject } from "../commit-lint.mjs";

const REPO = path.resolve(import.meta.dirname, "../..");
const readRepo = (rel) => fs.readFileSync(path.join(REPO, rel), "utf8");
const readme = readRepo("README.md");

test("plugin descriptions agree on the explicit pipeline entry point", () => {
  const plugin = JSON.parse(readRepo(".claude-plugin/plugin.json"));
  for (const pattern of [/OpenSpec/, /explicit command/, /model and effort/]) {
    assert.match(plugin.description, pattern);
  }
});

test("README records Claude Code invocation compatibility and acceptance limits", () => {
  const start = readme.indexOf("### Claude Code invocation");
  assert.ok(start >= 0, "invocation guidance exists");
  const guidance = readme.slice(start, readme.indexOf("\n## ", start));
  for (const text of [
    "/grandmaster <change-name>", "/grandmaster:grandmaster <change-name>",
    "disable-model-invocation: true", "pipeline this change", "claude -p", "/loop",
    "plain text", "Skill tool", "current user message", "after prose",
    "background work", "idle ceiling", "historical", "unverified", "pending",
    "https://code.claude.com/docs/en/skills#control-who-invokes-a-skill",
    "https://code.claude.com/docs/en/skills#where-you-write-the-skills-name",
    "https://code.claude.com/docs/en/headless#background-tasks-at-exit",
    "https://code.claude.com/docs/en/scheduled-tasks#run-a-prompt-repeatedly-with-loop",
  ]) assert.ok(guidance.includes(text), text);
});

test("AGENTS assigns routing documentation to the reference for Grandmaster", () => {
  const agents = readRepo("AGENTS.md");
  assert.match(agents, /`skills\/grandmaster\/SKILL.md` names no literal models, effort levels or tiers/);
  assert.match(agents, /When you change tier logic[^\n]*update the routing bullets in `docs\/REFERENCE.md`/);
  assert.doesNotMatch(agents, /update the "How the tier moves"/);
});

test("the compatibility manifest declares the same shared skills and preserves version ownership", () => {
  const plugin = JSON.parse(readRepo(".claude-plugin/plugin.json"));
  const marketplace = JSON.parse(readRepo(".claude-plugin/marketplace.json"));
  const manifest = JSON.parse(readRepo(".release-please-manifest.json"));
  assert.equal(plugin.skills, "./skills/");
  assert.equal(plugin.version, marketplace.metadata.version);
  assert.equal(plugin.version, manifest["."]);
});

test("the catalog offers one Grandmaster build without legacy renames", () => {
  const marketplace = JSON.parse(readRepo(".claude-plugin/marketplace.json"));
  assert.equal(marketplace.renames, undefined);
  assert.equal(marketplace.name, "grandmaster");
  assert.deepEqual(marketplace.plugins.map(({ name, source }) => [name, source]), ["grandmaster"].map((name) =>
    [name, { source: "git-subdir", url: "https://github.com/xycu/grandmaster.git", path: `plugins/${name}`, ref: "plugins" }]));
});

test("project settings cap Claude Code subagent depth at the string 2", () => {
  const settings = JSON.parse(readRepo(".claude/settings.json"));
  assert.equal(settings.env?.CLAUDE_CODE_MAX_SUBAGENT_SPAWN_DEPTH, "2");
});

test("the README offers optional string-valued project setup and a fresh session", () => {
  const text = readme;
  const block = text.split("### Claude Code subagent depth\n")[1]?.split("\n## ")[0];
  assert.ok(block, "the Configure subsection exists");
  assert.ok(text.indexOf("### Claude Code subagent depth") > text.indexOf("## ⚙️ Configure"));
  assert.ok(text.indexOf("### Claude Code subagent depth") < text.indexOf("## 📚 More"));
  const example = block.match(/```json\n([\s\S]*?)\n```/);
  assert.ok(example, "a mergeable JSON example exists");
  assert.equal(JSON.parse(example[1]).env.CLAUDE_CODE_MAX_SUBAGENT_SPAWN_DEPTH, "2");
  assert.match(block, /Plugin users enable delegation by merging/);
  assert.match(block, /every Claude session/);
  assert.match(block, /Commit the setting before creating run worktrees/);
  assert.match(block, /fresh Claude session/);
  assert.ok(block.includes("(docs/REFERENCE.md)"));
});

test("ADR-018 amends the historical enforcement gap and records pending live acceptance", () => {
  const text = readRepo("docs/ADR/ADR-018-no-nested-subagents.md");
  const block = text.split("## Amendment 2 — Harness depth cap\n")[1]?.split("\n## ")[0];
  assert.ok(block, "the amendment exists");
  for (const needle of [
    "2026-11-14", "supersedes the Context", "Consequences", "Not covered",
    "`env.CLAUDE_CODE_MAX_SUBAGENT_SPAWN_DEPTH` to the string `\"1\"`",
    "disallowedTools: Agent", "PreToolUse", "invocation identity checks",
    "Live acceptance is **unavailable**", "Manual row 2.4 stays pending",
    "https://code.claude.com/docs/en/env-vars",
    "https://code.claude.com/docs/en/sub-agents#let-subagents-spawn-their-own-subagents",
    "https://code.claude.com/docs/en/settings#settings-precedence",
  ]) assert.ok(block.includes(needle), needle);
});

test("ADR-018 exists and its rule lines follow the rule form", () => {
  const file = path.join(REPO, "docs/ADR/ADR-018-no-nested-subagents.md");
  assert.ok(fs.statSync(file).isFile());
  const rules = fs.readFileSync(file, "utf8").split("\n").filter((l) => l.includes("**GIVEN**"));
  assert.ok(rules.length > 0, "ADR-018 has rule lines");
  for (const rule of rules) assert.deepEqual(ruleProblems(rule), [], rule);
});

test("the deletion ban in contributor guidance and ADR-016 names removeTree", () => {
  const ADR = path.join(REPO, "docs/ADR/ADR-016-no-recursive-force-delete.md");
  assert.match(readRepo("AGENTS.md"), /removeTree/);
  assert.ok(fs.existsSync(ADR), "ADR-016 exists");
  assert.match(fs.readFileSync(ADR, "utf8"), /removeTree/);
});

test("3.6 ADR-009 rule lines follow the rule form and the decision rules are fixed before any run", () => {
  const adr = readRepo("docs/ADR/ADR-009-managed-agent-patterns.md");
  let fenced = false;
  const rules = adr.split("\n").filter((line) => {
    if (/^\s*```/.test(line)) { fenced = !fenced; return false; }
    return !fenced && line.includes("**GIVEN**");
  });
  assert.ok(rules.length >= 12, `ADR-009 has its rule lines (${rules.length})`);
  for (const line of rules) assert.deepEqual(ruleProblems(line), [], line);
  assert.match(adr, /^- \*\*Status:\*\* Accepted/m);
  for (const heading of ["## Context", "## Decision", "## Consequences", "## Alternatives considered", "## Live checks", "### A/B result"]) {
    assert.ok(adr.split("\n").includes(heading), heading);
  }
  assert.match(adr, /### A\/B result\n\nPending\./);
  for (const check of ["Live check 1", "Live check 2"]) assert.match(adr, new RegExp(`\\| ${check} \\|.*\\| Done 2026-11-08`));
  assert.match(adr, /\| Live check P0 \|.*\| Pending \|/);
  // The advisor rule: precondition P0 and the four conditions over at least 5 comparable pairs.
  assert.match(adr, /`totalTokens` includes the advisor's tokens\. If it does not, no advisor pair can be read and `advisor\.enabled` stays `false`/);
  assert.match(adr, /at least 5 comparable pairs/);
  assert.match(adr, /The sum of `steps` of the advisor arm is below the baseline's/);
  assert.match(adr, /The sum of `failedAttempts` of the advisor arm is at most the baseline's/);
  assert.match(adr, /The median `dropPercent` is -10 or higher/);
  assert.match(adr, /One A\/A pair .* has an absolute `dropPercent` below 10/);
  assert.match(adr, /no more failed `score` attempts than the baseline in total and no halt, and live checks 1 and 2 passed/);
  // The alternatives the plan names.
  for (const alt of ["nested `Agent` call", "reads `advisorModel`", "`research` and `frame`", "fallback to `general-purpose`", "A hook"]) {
    assert.ok(adr.includes(alt), alt);
  }
});

test("the advisor and contributor indexes point to the records", () => {
  const adrIndex = readRepo("docs/ADR/README.md");
  assert.ok(adrIndex.includes("ADR-009") && adrIndex.includes("advisor"));
  const agents = readRepo("AGENTS.md");
  for (const part of ["shared/test/README.md", "docs/ADR/README.md"]) assert.ok(agents.includes(part), part);
});

test("the README documents the init limits and PR comment flag", () => {
  assert.match(readme, /OpenSpec change name/);
  assert.ok(readme.includes("1–100 characters"));
  assert.ok(readme.includes("lowercase letters, digits and hyphens, starting with a letter or digit"));
  assert.ok(readme.includes("--pr-comment"));
});

const ADR_RULES = [
  "- **GIVEN** a run started without `--pr-comment` **WHEN** the run ends **THEN** the orchestrator **MUST NOT** call `pr-comment.mjs`.",
  "- **GIVEN** the router runs any command **WHEN** it handles a step **THEN** it **MUST NOT** call `gh`.",
  "- **GIVEN** `pr-comment.mjs` cannot reach an open pull request **WHEN** it handles the failure **THEN** it **MUST** skip the comment and exit 0.",
  "- **GIVEN** the script finds a marker comment by the viewer **WHEN** it posts **THEN** it **MUST** edit that comment instead of creating another.",
  "- **GIVEN** the script posts **WHEN** it builds the body **THEN** it **MUST NOT** pass the body as a command argument.",
  "- **GIVEN** `--report` does not name a file `report.md` inside a directory `agent-smith` **WHEN** the script starts **THEN** it **MUST** refuse it as a usage error.",
  "- **GIVEN** the script has run **WHEN** the orchestrator records the result **THEN** it **MUST NOT** write under `context/changes/<id>/`.",
];

test("ADR-003 has a PR comment section with exactly seven rule lines, each once", () => {
  const adr = readRepo("docs/ADR/ADR-003-rigor-gated-routing.md");
  const archive = adr.indexOf("### Archive adapter");
  const start = adr.indexOf("### PR comment");
  const end = adr.indexOf("## Alternatives considered");
  assert.ok(archive >= 0 && start > archive && end > start, "section order");
  const lines = adr.slice(start, end).split("\n");
  assert.equal(lines.filter((l) => l.includes("**GIVEN**")).length, 7);
  for (const rule of ADR_RULES) assert.equal(lines.filter((l) => l === rule).length, 1, rule);
});

test("AGENTS.md names the script in Hard Rules and Commands and the test index names the test file", () => {
  const agents = readRepo("AGENTS.md");
  const commandsAt = agents.indexOf("## Commands");
  const rules = agents.slice(agents.indexOf("## Hard Rules"), commandsAt);
  const commands = agents.slice(commandsAt, agents.indexOf("\n## ", commandsAt + 1));
  assert.ok(rules.includes("pr-comment.mjs"));
  assert.ok(commands.includes("pr-comment.mjs"));
  assert.ok(readRepo("shared/test/README.md").includes("pr-comment.test.mjs"));
});

// ADR prose may discuss the keywords, so ADRs check only rule lines outside fenced code.
function outsideFences(text) {
  let fenced = false;
  return text.split("\n").map((line) => {
    if (/^\s*```/.test(line)) { fenced = !fenced; return ""; }
    return fenced ? "" : line;
  });
}

test("ADR rule lines follow the rule form", () => {
  const dir = path.join(REPO, "docs/ADR");
  const files = fs.readdirSync(dir).filter((f) => /^ADR-\d{3}-.*\.md$/.test(f));
  for (const f of files) {
    const lines = outsideFences(fs.readFileSync(path.join(dir, f), "utf8"));
    for (const line of lines.filter(l => l.includes("**GIVEN**"))) assert.deepEqual(ruleProblems(line), [], f + ": " + line);
  }
});

test("the types of the commit rule are Conventional Commits types without chore", () => {
  const COMMIT_RULE = readRepo("skills/grandmaster/prompts/os-apply.md").split("\n").find(line => line.includes("Conventional Commits"));
  const listed = [...COMMIT_RULE.matchAll(/`(feat|fix|refactor|perf|test|docs|chore)`/g)].map((m) => m[1]);
  assert.deepEqual(listed.slice(0, 6), ["feat", "fix", "refactor", "perf", "test", "docs"]);
  assert.ok(listed.slice(0, 6).every((t) => TYPES.includes(t) && t !== "chore"));
});

test("derived PR titles pass commit lint", () => {
  const t = (subjects) => prTitleFor("demo", CHANGE_MD, subjects);
  for (const subjects of [[], ["feat(demo)!: b"], ["revert: x", "docs: y"], ["build: z"]]) assert.equal(lintSubject(t(subjects)), null);
});

test("prTitleFor: the type list is the one of tools/commit-lint.mjs", () => {
  for (const type of TYPES) assert.equal(prTitleFor("demo", null, [`${type}: x`]), `${type}(demo): demo`);
  const src = fs.readFileSync(SCRIPT, "utf8");
  const list = /const TYPE_RANK = \[(.*)\];/.exec(src)[1].split(",").map((x) => x.trim().replaceAll('"', ""));
  assert.deepEqual([...list].sort(), [...TYPES].sort());
});

test("both guides document installation, OpenSpec setup and a reversible 2.0.x handoff", () => {
  for (const file of ["README.md", "docs/REFERENCE.md"]) {
    const guide = readRepo(file);
    for (const command of [
      "/plugin marketplace add xycu/grandmaster", "/plugin install grandmaster@grandmaster",
      "codex plugin marketplace add xycu/grandmaster", "codex plugin add grandmaster@grandmaster",
      "openspec config set profile custom", `openspec config set workflows '["propose","apply","verify"]'`,
      "openspec init --tools claude,codex --profile custom",
    ]) assert.ok(guide.split("\n").includes(command), file + " " + command);
    for (const phrase of [
      "/grandmaster <change-name>", "/grandmaster:grandmaster", "explicitly select `grandmaster`",
      "OpenSpec 2.0.0", "openspec-verify-change", ".agents/skills/.openspec-target", ".claude/skills/",
      "openspec new change", "openspec/orchestrate-policy.json",
    ]) assert.ok(guide.includes(phrase), file + " " + phrase);
    const handoff = guide.split("## Moving from OpenSpec 2.0.x\n")[1]?.split("\n## ")[0];
    assert.ok(handoff, file);
    for (const phrase of [
      "local catalog", "installation scope", "restorable copy", "original installation", "guard revision",
      "fresh session", "only the old OpenSpec plugin", "Keep the old catalog", "10x", "Rollback",
      "status <change-name>", "verify-archive <change-name>", "chain: \"openspec\"", "grandmaster:step",
      "@openspec-orchestrate/prompts/", "@grandmaster/prompts/", "No run conversion",
    ]) assert.ok(handoff.includes(phrase), file + " " + phrase);
  }
});

test("current contributor links and license identify Grandmaster and preserve attribution", () => {
  const security = "https://github.com/xycu/grandmaster/blob/main/SECURITY.md";
  for (const template of ["ISSUE_TEMPLATE/bug_report.yml", "ISSUE_TEMPLATE/config.yml",
    "ISSUE_TEMPLATE/feature_request.yml", "pull_request_template.md"]) {
    const text = readRepo(".github/" + template);
    assert.ok(text.includes(security), template);
    assert.doesNotMatch(text, /xycu\/10x-orchestrate/);
  }
  assert.ok(readRepo(".github/pull_request_template.md").includes("https://github.com/xycu/grandmaster/blob/main/CONTRIBUTING.md"));
  assert.ok(readRepo("CONTRIBUTING.md").includes("https://github.com/xycu/grandmaster.git"));
  assert.ok(readRepo("SECURITY.md").includes("docs/REFERENCE.md#step-safety-and-pre-publication-acceptance"));
  assert.ok(readme.includes("https://github.com/xycu/grandmaster/releases"));
  const license = readRepo("LICENSE");
  assert.ok(license.includes("https://github.com/xycu/grandmaster/blob/main/CONTRIBUTING.md#contribution-permission"));
  for (const text of [readme, license, readRepo("CONTRIBUTING.md")]) {
    assert.ok(text.includes("Błażej Ksycki") && text.includes("CC BY-NC-ND 4.0"));
  }
});

test("the project configuration and active specs describe Grandmaster", () => {
  const config = readRepo("openspec/config.yaml");
  assert.match(config, /^schema: spec-driven$/m);
  assert.ok(config.trimEnd().split("\n").length < 40);
  for (const part of ["Grandmaster", "skills/grandmaster/prompts/", "skills/grandmaster/test/",
    "shared/test/", "tools/test/", "context/archive/", "no npm dependencies", "GIVEN/WHEN/THEN"]) {
    assert.ok(config.includes(part), part);
  }
  assert.ok(readRepo("openspec/specs/openspec-project-config/spec.md").includes("Grandmaster"));
  const spec = readRepo("openspec/specs/publication-report/spec.md");
  assert.match(spec, /Grandmaster SHALL carry/);
  const line = "Pull request: the final commit failed, <commitError>. Uncommitted files remain only in the run worktree <run root>";
  assert.ok(spec.includes(line) && readRepo("skills/grandmaster/SKILL.md").includes(line));
  for (const text of [config, spec]) assert.doesNotMatch(text, /both chains|10x|openspec-orchestrate/i);
});

test("the shipped reference preserves safety, routing, accounting and recovery guidance", () => {
  const ref = readRepo("docs/REFERENCE.md");
  for (const heading of ["Routing order", "Tiers, rigor and budget", "Step safety and pre-publication acceptance",
    "Result-write recovery", "Observed token accounting", "Accounting activation and rollback",
    "OpenSpec 2.0.0 setup and upgrade", "Run isolation", "Pull request (always)", "PR comment (opt-in)"]) {
    assert.ok(ref.includes("## " + heading + "\n"), heading);
  }
  for (const phrase of ["grandmaster:step", "GRANDMASTER_CLAUDE_SESSION", "Codex loads no plugin hooks",
    "refs/orchestrate/", "openspec/changes/<change-name>/orchestrate/", "orchestrate:pr-report",
    "shared/rules/top.md", "git push", "never calls `gh`", "legacy 10x"]) assert.ok(ref.includes(phrase), phrase);
});

test("each local test appears exactly once in its own index", () => {
  for (const dir of ["tools/test", "shared/test", "skills/grandmaster/test"]) {
    const files = fs.readdirSync(path.join(REPO, dir)).filter(file => file.endsWith(".test.mjs")).sort();
    const rows = [...readRepo(dir + "/README.md").matchAll(/^\| `([\w-]+\.test\.mjs)` \|/gm)];
    assert.deepEqual(rows.map(match => match[1]).sort(), files, dir);
  }
});

test("the split decision and indexes preserve upstream records and development tooling", () => {
  const index = readRepo("docs/ADR/README.md");
  const decision = "ADR-027-standalone-grandmaster.md";
  assert.ok(index.includes("](" + decision + ")"));
  const split = readRepo("docs/ADR/" + decision);
  for (const id of ["ADR-008", "ADR-020", "ADR-025", "ADR-026"]) {
    assert.ok(index.split("\n").some(line => line.includes("[" + id + "]") && line.includes("ADR-027")), id);
    assert.ok(split.includes(id), id);
  }
  for (const part of ["c6bc1b55cf36787eeda72ba034fbeb24e8733f41", "v3.0.0", "GitHub-hosted Linux", "rollback"]) {
    assert.ok(split.includes(part), part);
  }
  const foundation = readRepo("context/foundation/README.md");
  for (const file of ["health-check.md", "prd.md", "roadmap.md", "shape-notes.md", "stack-assessment.md",
    "lessons.md", "orchestrate-policy.json"]) {
    assert.ok(foundation.includes("](" + file + ")") && readRepo("context/foundation/" + file).length, file);
  }
  assert.ok(foundation.includes("https://github.com/xycu/10x-orchestrate"));
});
