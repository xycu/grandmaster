import test, { after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  cleanEnv, cleanupAll, pluginName, pluginCopy, writeLog, writeMetaFile, readMetaFile, entry, run, gitAvailable, gitEnv,
  gitInit, commitFiles, ruleTail as expectedTail,
} from "../../../shared/test/helpers.mjs";
import { makeOpenspecProject, initOpenspec } from "./openspec-helpers.mjs";
import { pluginPolicy } from "../../../shared/scripts/state.mjs";
import { loadChains } from "../../../shared/scripts/chains.mjs";
import { ruleTail, checkPrompts, promptProblem } from "../../../shared/scripts/flow.mjs";
import { removeTree } from "../../../shared/scripts/remove-tree.mjs";

await loadChains();

const OS_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const POLICY = pluginPolicy();
const SUFFIX = POLICY.prompts.suffix;
const TOP = fs.readFileSync(path.resolve(import.meta.dirname, "../../../shared/rules/top.md"), "utf8").trim();
const TOP_LINES = TOP.split("\n");
const RESULT_LINE = TOP_LINES.at(-1);
const OS_CHAIN = fs.readFileSync(path.join(OS_DIR, "rules/chain.md"), "utf8").trim();
const HEX16 = /^[0-9a-f]{16}$/;
const noGit = !gitAvailable() && "git is not available";

const scratch = [];
after(() => {
  cleanupAll();
  for (const dir of scratch.splice(0)) removeTree(dir);
});

const tmp = (prefix) => {
  const dir = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), prefix));
  scratch.push(dir);
  return dir;
};

// A scratch rule tree in the plugin layout with shared and skill directories.
function ruleTree(files) {
  const root = tmp("as-rules-");
  const dirs = { shared: path.join(root, "shared"), openspec: path.join(root, "skills/grandmaster") };
  for (const [rel, text] of Object.entries(files)) {
    const file = path.join(root, rel);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    if (text === null) fs.mkdirSync(file);
    else fs.writeFileSync(file, text);
  }
  fs.mkdirSync(dirs.openspec, { recursive: true });
  return dirs;
}

function runCopy(copy, project, args) {
  const res = spawnSync(process.execPath, [copy.route, ...args], { cwd: project.root, encoding: "utf8", env: cleanEnv() });
  let json = null;
  try { json = JSON.parse(res.stdout); } catch { /* leave null */ }
  return { status: res.status, json, stdout: res.stdout };
}

// Asserts that each part occurs in `text` once and in the given order.
function inOrder(text, parts, label) {
  let at = -1;
  for (const part of parts) {
    const next = text.indexOf(part);
    assert.ok(next >= 0, `${label}: missing ${part.slice(0, 60)}`);
    assert.equal(text.indexOf(part, next + 1), -1, `${label}: ${part.slice(0, 60)} occurs twice`);
    assert.ok(next > at, `${label}: ${part.slice(0, 60)} is out of order`);
    at = next;
  }
}

test("(a) an OpenSpec run prompt: template, chain defaults, suffix, chain file, top.md, RESULT line last", () => {
  const project = makeOpenspecProject({ policy: { prompts: { "chain-openspec": "Chain default of OpenSpec for {id}." } } });
  const res = initOpenspec(project, "Add a greeting script");
  assert.equal(res.json.step, "os-propose", res.stdout);
  const prompt = res.json.prompt;
  inOrder(prompt, ["Run /openspec-propose", "Chain default of OpenSpec for demo.", SUFFIX, OS_CHAIN.replaceAll("{id}", "demo"), TOP], "os-propose");
  assert.equal(prompt.includes("Chain default of 10x"), false);
  assert.equal(prompt.split("\n").at(-1), RESULT_LINE);
});

test("(e) the os-archive prompt of the OpenSpec chain ends with the chain file and top.md", { skip: noGit }, () => {
  const project = makeOpenspecProject({ proposal: true, specs: 1, tasks: { done: 2, open: 0 }, verify: "Verdict: PASS\nCritical: 0\nWarnings: 0\n" });
  writeLog(project, [entry(1, "os-apply", { template: "os-apply" }), entry(2, "os-verify", { review: { verdict: "PASS", critical: 0, warnings: 0 } })]);
  writeMetaFile(project, { id: "demo", goal: "Add a thing", chain: "openspec", archive: true });
  gitInit(project);
  commitFiles(project, ["README.md"]);
  const res = run(project, ["next", project.id], { env: gitEnv(project) });
  assert.equal(res.json.action, "archive", res.stdout);
  assert.equal(res.json.agent, `${pluginName}:step`);
  assert.ok(res.json.prompt.endsWith("\n\n" + SUFFIX + "\n\n" + OS_CHAIN.replaceAll("{id}", "demo") + "\n\n" + TOP), res.json.prompt.slice(-600));
});

test("(f) the chain defaults and the os-archive template take only {id}", () => {
  const res = initOpenspec(makeOpenspecProject({ policy: { prompts: { "chain-openspec": "Goal {goal}" } } }), "Add a thing");
  assert.equal(res.json.action, "halt", res.stdout);
  assert.match(res.json.reason, /policy\.prompts\.chain-openspec uses \{goal\}, which the router never fills\. Known placeholders: id\./);
  const over = (text) => promptProblem({ ...POLICY, prompts: { ...POLICY.prompts, "os-archive": text } });
  assert.equal(over("Archive {id}."), null);
  assert.match(over("Archive {id} for {goal}."), /^policy\.prompts\.os-archive uses \{goal\}, which the router never fills\. Known placeholders: id\. /);
});

test("(h) the chain file opens with its always-true heading", () => {
  assert.match(OS_CHAIN.split("\n")[0], /^Always-true rules of the OpenSpec chain:$/);
});

test("(b) a prompts.suffix override replaces the defaults and keeps every line of top.md", () => {
  const project = makeOpenspecProject({ policy: { prompts: { suffix: "My own defaults." } } });
  const prompt = initOpenspec(project, "fix typo").json.prompt;
  assert.ok(prompt.endsWith("\n\n" + expectedTail("My own defaults.", { step: "os-propose" })), prompt.slice(-400));
  for (const line of TOP_LINES) assert.ok(prompt.includes(line), line);
  for (const line of SUFFIX.split("\n").filter((l) => l.includes("**GIVEN**"))) assert.equal(prompt.includes(line), false, line);
});

test("(c) ruleTail reads the step file and the chain file and skips a missing file or a bad step name", () => {
  const dirs = ruleTree({
    "shared/rules/top.md": "TOP\n",
    "skills/grandmaster/rules/chain.md": "COS {id}\n",
    "skills/grandmaster/rules/steps/os-apply.md": "SOS {id} {goal}\n",
    "skills/grandmaster/rules/x.md": "BAD\n",
  });
  const policy = { prompts: { suffix: "SUF", "chain-openspec": "DOS {id}" } };
  const vars = { id: "d", goal: "g" };
  assert.equal(ruleTail(policy, { chain: "openspec", step: "os-apply", vars, dirs }), "DOS d\n\nSUF\n\nSOS d g\n\nCOS d\n\nTOP");
  assert.equal(ruleTail(policy, { chain: "openspec", step: "os-verify", vars, dirs }), "DOS d\n\nSUF\n\nCOS d\n\nTOP", "a missing step file reads as none");
  assert.equal(ruleTail(policy, { chain: "openspec", step: "../x", vars, dirs }), "DOS d\n\nSUF\n\nCOS d\n\nTOP", "a step name outside the pattern is not read");
  assert.equal(ruleTail(policy, { chain: "openspec", step: "os-propose", vars, dirs: ruleTree({ "shared/rules/top.md": "TOP" }) }),
    "DOS d\n\nSUF\n\nTOP", "no chain file and no step file");
});

test("(d) a missing top.md throws, and checkPrompts turns it into the halt text", () => {
  const dirs = ruleTree({ "skills/grandmaster/rules/chain.md": "COS\n" });
  const policy = { prompts: { suffix: "SUF" }, steps: { "os-apply": {} } };
  assert.throws(() => ruleTail(policy, { chain: "openspec", step: "os-apply", dirs }), { message: "shared/rules/top.md cannot be read" });
  assert.throws(() => checkPrompts(policy, dirs),
    { message: "shared/rules/top.md cannot be read. The result file and the log are untouched: restore the plugin file and run next again." });
});

test("(d) an unreadable chain.md (a folder in its place) throws in ruleTail and in checkPrompts", () => {
  const dirs = ruleTree({ "shared/rules/top.md": "TOP\n", "skills/grandmaster/rules/chain.md": null });
  const policy = { prompts: { suffix: "SUF" }, steps: { "os-apply": {} } };
  assert.throws(() => ruleTail(policy, { chain: "openspec", step: "os-apply", dirs }), { message: "skills/grandmaster/rules/chain.md cannot be read" });
  assert.throws(() => checkPrompts(policy, dirs), /^Error: skills\/grandmaster\/rules\/chain\.md cannot be read\. /);
});

test("(d) init in a plugin copy without rules/top.md halts and writes nothing", () => {
  const copy = pluginCopy();
  fs.unlinkSync(path.join(copy.root, "shared/rules/top.md"));
  const project = makeOpenspecProject();
  const res = runCopy(copy, project, ["init", project.id, "--goal", "fix typo"]);
  assert.equal(res.json?.action, "halt", res.stdout);
  assert.match(res.json.reason, /shared\/rules\/top\.md cannot be read\. Restore the plugin file\. Nothing was written\./);
  assert.equal(fs.existsSync(path.join(project.agentDir, "meta.json")), false);
  assert.equal(fs.existsSync(path.join(project.agentDir, "run.jsonl")), false);
});

test("(g) the ruleFiles provenance section is a hash and changes when a rule file changes", () => {
  const copy = pluginCopy();
  const record = () => {
    const project = makeOpenspecProject();
    const res = runCopy(copy, project, ["init", project.id, "--goal", "fix typo"]);
    assert.equal(res.json?.action, "run", res.stdout);
    return readMetaFile(project).provenance.sections;
  };
  const before = record();
  assert.match(before.ruleFiles, HEX16);
  fs.appendFileSync(path.join(copy.root, "skills/grandmaster/rules/chain.md"), "Changed.\n");
  const after = record();
  assert.notEqual(after.ruleFiles, before.ruleFiles);
  assert.deepEqual({ ...after, ruleFiles: null }, { ...before, ruleFiles: null }, "only ruleFiles moves");
  fs.writeFileSync(path.join(copy.root, "skills/grandmaster/rules/README.md"), "Index only.\n");
  assert.equal(record().ruleFiles, after.ruleFiles, "README.md is not a rule file");
  fs.appendFileSync(path.join(copy.root, "shared/rules/top.md"), "Changed.\n");
  assert.notEqual(record().ruleFiles, after.ruleFiles);
});

test("(h) top.md opens with its always-true heading and holds both precedence rules, the higher-level-wins clause included", () => {
  assert.match(TOP_LINES[0], /^Always-true rules for every step of a run\./);
  const rules = TOP_LINES.filter((l) => l.includes("**GIVEN**"));
  const always = rules.filter((l) => l.includes("at least one of them stands under an always-true heading"));
  assert.equal(always.length, 1);
  assert.match(always[0], /\*\*MUST\*\* follow the always-true rule/);
  assert.match(always[0], /the rule for every step wins over the rule of the chain, which wins over the rule of the step/);
  const earlier = rules.filter((l) => l.includes("neither stands under an always-true heading"));
  assert.equal(earlier.length, 1);
  assert.match(earlier[0], /\*\*MUST\*\* follow the rule written earlier in this prompt/);
  assert.ok(TOP_LINES.indexOf(always[0]) < TOP_LINES.findIndex((l) => l.startsWith("RESULT:")));
  // The overridable suffix opens with the default heading.
  assert.match(SUFFIX.split("\n")[0], /^Default rules for every step\. A rule earlier in this prompt may change them\.$/);
});
