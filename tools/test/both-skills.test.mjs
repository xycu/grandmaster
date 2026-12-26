// Historical and sibling installations are fixtures, never loaded as workflows.
import test, { after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { chainFixture } from "../../shared/test/chains.mjs";
import {
  cleanupAll, copyShared, init, pluginCopy, readMetaFile, run,
} from "../../shared/test/helpers.mjs";
import { fixture } from "../../shared/test/prepare-run-helpers.mjs";
import { effectiveIsolation, override, success } from "../../shared/test/prepare-run-cases.mjs";
import { promptText } from "../../shared/scripts/flow.mjs";

after(cleanupAll);

const REPO = path.resolve(import.meta.dirname, "../..");
const { makeProject: makeOpenspecProject, init: initOpenspec, moveToArchive } = chainFixture("openspec");
const PROPOSED = { proposal: true, specs: 1, tasks: { done: 0, open: 2 } };
const exists = (project, rel) => fs.existsSync(path.join(project.root, rel));

test("prompt references stay within Grandmaster and shared resources", () => {
  const text = part => promptText({ prompts: { t: [part] } }, "t");
  assert.equal(text("@grandmaster/prompts/os-archive.md"), text("@prompts/os-archive.md"));
  assert.equal(text("@prompts/advisor.md"), fs.readFileSync(path.join(REPO, "shared/prompts/advisor.md"), "utf8").trim());
  for (const ref of ["@10x-orchestrate/prompts/plan.md", "@openspec-orchestrate/prompts/os-archive.md", "@prompts/../policy.md"]) {
    assert.throws(() => text(ref), /cannot be read|bad reference/);
  }
});

test("an unreadable OpenSpec policy fragment halts init and names the file (ADR-013 Amendment 1)", () => {
  const copy = pluginCopy();
  const fragment = path.join(copy.root, "skills/grandmaster/policy.json");
  fs.writeFileSync(fragment, "{ not json");
  const project = makeOpenspecProject();
  const res = run(project, ["init", project.id, "--goal", "fix typo"], { script: copy.route });
  assert.equal(res.status, 1, res.stdout);
  assert.equal(res.json.action, "halt");
  assert.equal(res.json.reason, `Cannot read ${fragment}`);
  assert.equal(fs.existsSync(path.join(project.root, "openspec/changes", project.id, "orchestrate/run.jsonl")), false);
});

test("a change to the OpenSpec rules moves only the ruleFiles provenance section of an OpenSpec run", () => {
  const copy = pluginCopy();
  const record = () => {
    const project = makeOpenspecProject();
    const res = run(project, ["init", project.id, "--goal", "fix typo"], { script: copy.route });
    assert.equal(res.json?.action, "run", res.stdout);
    return readMetaFile(project).provenance.sections;
  };
  const before = record();
  fs.appendFileSync(path.join(copy.root, "skills/grandmaster/rules/chain.md"), "Changed.\n");
  const after = record();
  assert.notEqual(after.ruleFiles, before.ruleFiles);
  assert.deepEqual({ ...after, ruleFiles: null }, { ...before, ruleFiles: null });
});

test("policy projection follows changed shipped defaults and OpenSpec fragments", () => {
  const p = fixture();
  const plugin = path.join(p.base, "plugin");
  copyShared(plugin);
  fs.cpSync(path.join(REPO, "skills"), path.join(plugin, "skills"), { recursive: true });
  const script = path.join(plugin, "shared/scripts/prepare-run.mjs");
  const base = path.join(plugin, "shared/policy.json");
  const fragment = path.join(plugin, "skills/grandmaster/policy.json");
  fs.writeFileSync(base, JSON.stringify({ isolation: { require: false, branchPrefix: "base/" } }));
  fs.writeFileSync(fragment, JSON.stringify({ isolation: { require: true, branchPrefix: "fragment/" } }));
  override(p, { isolation: {} });
  assert.equal(effectiveIsolation(p, path.dirname(script)), true);
  assert.equal(success(p, "created", { script }).branch, "fragment/demo");
  fs.writeFileSync(fragment, JSON.stringify({ isolation: { require: false } }));
  assert.equal(effectiveIsolation(p, path.dirname(script)), false);
  success(p, "opt-out", { script });
});

test("a 10x init on an OpenSpec run halts and writes nothing", () => {
  const project = makeOpenspecProject();
  assert.equal(initOpenspec(project, "Add a thing").status, 0);
  const metaBefore = fs.readFileSync(path.join(project.agentDir, "meta.json"), "utf8");
  for (const extra of [["--chain", "10x"], ["--chain=10x", "--chain=openspec"]]) {
    const res = init(project, "Add a thing", extra);
    assert.equal(res.status, 1, res.stdout);
    assert.equal(res.json.action, "halt");
    assert.match(res.json.reason, /Invalid --chain/);
  }
  assert.equal(exists(project, "context/changes/demo"), false);
  assert.equal(fs.readFileSync(path.join(project.agentDir, "meta.json"), "utf8"), metaBefore);
});

test("--chain 10x on an OpenSpec run halts", () => {
  const project = makeOpenspecProject(PROPOSED);
  assert.equal(initOpenspec(project, "Add a thing").status, 0);
  for (const cmd of ["next", "status", "risk", "verify-archive"]) {
    const res = run(project, [cmd, "demo", "--chain", "10x"]);
    assert.equal(res.status, 1, `${cmd}: ${res.stdout}`);
    assert.match(res.json.reason, /Invalid --chain 10x/, cmd);
  }
  assert.equal(exists(project, "context/changes/demo"), false);
});

test("both selectors preserve damaged-state diagnostics and only verify the OpenSpec archive", () => {
  const project = makeOpenspecProject(PROPOSED);
  const first = initOpenspec(project, "Add a thing");
  assert.equal(first.json.action, "run");
  const file = path.join(project.agentDir, "meta.json");
  fs.writeFileSync(file, "[]");
  const selectors = [[], ["--chain", "openspec"]];
  for (const flags of selectors) {
    const refused = run(project, ["init", "demo", ...flags]);
    assert.equal(refused.json.action, "halt");
    assert.ok(refused.json.reason.includes(file + ": Expected a JSON object"), refused.stdout);
    const plain = run(project, ["status", "demo", ...flags]);
    assert.equal(plain.status, 0, plain.stdout);
    assert.equal(plain.json.host, null);
    assert.equal(plain.json.providerMode, null);
    assert.equal(plain.json.steps[0].step, first.json.step);
    assert.ok(plain.json.metadataProblem.includes(file + ": Expected a JSON object"));
    assert.equal(run(project, ["verify-archive", "demo", ...flags]).json.archived, false);
  }
  const archive = "openspec/changes/archive/2026-02-03-demo";
  moveToArchive(project, "2026-02-03");
  const sibling = path.join(project.root, "context/archive/2026-02-04-demo/orchestrate");
  fs.mkdirSync(sibling, { recursive: true });
  fs.writeFileSync(path.join(sibling, "meta.json"), "[]");
  for (const flags of selectors) {
    const verified = run(project, ["verify-archive", "demo", ...flags]);
    assert.equal(verified.status, 0, verified.stdout);
    assert.equal(verified.json.archived, true);
    assert.equal(verified.json.path, archive);
  }
});

test("a sibling policy and archive never supply the local workflow", () => {
  const project = makeOpenspecProject();
  const foreign = path.join(project.root, "context");
  fs.mkdirSync(path.join(foreign, "foundation"), { recursive: true });
  fs.writeFileSync(path.join(foreign, "foundation/orchestrate-policy.json"), "{bad");
  fs.mkdirSync(path.join(foreign, "archive/2026-02-04-demo/orchestrate"), { recursive: true });
  fs.writeFileSync(path.join(foreign, "archive/2026-02-04-demo/orchestrate/meta.json"), "{}");
  assert.equal(init(project, "Add a thing").json.step, "os-propose");
});
