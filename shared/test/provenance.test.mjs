// Tests for run provenance: the record in meta.json, drift, legacy runs and the compare warnings.
// Black-box through the CLI in scratch projects. Test names start with the plan row number.
// A test that changes a plugin file (a prompt, plugin.json, agents/) edits a scratch copy of the plugin tree and
// spawns that copy's route.mjs. The repository files are never edited.
import { pluginPolicy } from "../scripts/state.mjs";
import test, { after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import {
  cleanEnv, cleanupAll, pluginCopy, run, init, writeResult, readMetaFile, writeMetaFile, writeLog,
  entry,
} from "./helpers.mjs";
import { chainFixture } from "./chains.mjs";
const { makeProject, writeFirstStep } = chainFixture("openspec");
const REPO = path.resolve(import.meta.dirname, "../..");
const readJson = (file) => JSON.parse(fs.readFileSync(file, "utf8"));
const DEFAULT = pluginPolicy();
const PLUGIN = readJson(path.join(REPO, ".claude-plugin/plugin.json"));
const HEX16 = /^[0-9a-f]{16}$/;
// chrome is the effective setting: on unless the run stored --chrome false.
const NO_FLAGS = { providerMode: "claude", chain: "openspec", archive: false, chrome: true, "score.minRigor": null, "agents.restricted": false, "advisor.enabled": false };

after(cleanupAll);

// The record a fresh init writes in a scratch project with this override.
function freshRecord(policy = null, goal = "fix typo") {
  const project = makeProject({ policy });
  const res = init(project, goal);
  assert.equal(res.status, 0, res.stdout);
  return readMetaFile(project).provenance;
}

// ---- scratch copy of the plugin tree ---------------------------------------------------

// Runs the copy's route.mjs in the project root, as helpers.run does for the real one.
function runCopy(copy, project, args) {
  const res = spawnSync(process.execPath, [copy.route, ...args], { cwd: project.root, encoding: "utf8", env: cleanEnv() });
  let json = null;
  try { json = JSON.parse(res.stdout); } catch { /* leave null */ }
  return { status: res.status, json, stdout: res.stdout, stderr: res.stderr };
}

function copyRecord(copy, args = []) {
  const project = makeProject();
  const res = runCopy(copy, project, ["init", project.id, "--goal", "fix typo", ...args]);
  assert.equal(res.status, 0, res.stdout);
  return readMetaFile(project).provenance;
}

// ---- 1.1 the record --------------------------------------------------------------------

test("1.1 policy.json ships the provenance block", () => {
  assert.deepEqual(DEFAULT.provenance, { ignore: ["compare", "provenance", "prices", "coAuthor"], expected: { pinned: ["ladder", "rigor", "score"], unpinned: ["score"] } });
});

test("1.1 a fresh init writes schemaVersion, plugin, a hash per section except the ignored ones, prompts, agentFiles, ruleFiles and flags", () => {
  const rec = freshRecord();
  assert.deepEqual(Object.keys(rec).sort(), ["flags", "plugin", "schemaVersion", "sections"]);
  assert.equal(rec.schemaVersion, 1);
  assert.equal(rec.plugin, PLUGIN.version);
  const want = [...Object.keys(DEFAULT).filter((k) => !["compare", "provenance", "prices", "coAuthor"].includes(k)), "agentFiles", "ruleFiles", "hookFiles"].sort();
  assert.ok(want.includes("prompts"));
  assert.deepEqual(Object.keys(rec.sections), want, "every section but compare, provenance, prices and coAuthor, sorted");
  for (const [name, hash] of Object.entries(rec.sections)) {
    if (name === "agentFiles") assert.ok(hash === null || HEX16.test(hash), `agentFiles ${hash}`);
    else if (name === "ruleFiles") assert.match(hash, HEX16, "the shipped rule files hash");
    else assert.match(hash, HEX16, name);
  }
  assert.equal(new Set(Object.values(rec.sections).filter((h) => h !== null)).size, want.length - (rec.sections.agentFiles === null ? 1 : 0), "distinct sections give distinct hashes");
  assert.deepEqual(rec.flags, NO_FLAGS);
});

// A scratch project that models one checkout, as in compare.test.mjs: executed entries with usage and a meta file.
function side({ totals = [600], meta = {}, policy = null } = {}) {
  const project = makeProject({ policy });
  const steps = ["os-propose", "os-apply"];
  writeLog(project, totals.map((t, i) => entry(i + 1, steps[i % steps.length], { usage: { totalTokens: t, toolUses: 1, durationMs: 1 } })));
  writeMetaFile(project, { id: project.id, goal: "fix typo", chain: "openspec", baseSha: "a".repeat(40), rigor: { level: "standard" }, outcome: { action: "done" }, ...meta });
  return project;
}

// `compare` run from the routed project against the baseline project.
const compare = (routed, baseline, extra = []) => run(routed, ["compare", routed.id, "--baseline", baseline.root, ...extra]);

// The output fields provenance must never change.
const verdictOf = (j) => ({ comparable: j.comparable, reasons: j.reasons, dropPercent: j.dropPercent, verdict: j.verdict, pinned: j.pinned, targetDropPercent: j.targetDropPercent });

test("1.5 compare stays silent when both sides lack provenance and warns provenance-unknown when exactly one does", () => {
  const rec = freshRecord();
  const none = compare(side(), side({ totals: [1000] }));
  assert.equal(none.status, 0, none.stdout);
  assert.deepEqual(none.json.warnings, ["legacy-usage-scope"]);
  assert.equal(none.json.baseline.provenance, null);
  assert.equal(none.json.routed.provenance, null);

  const baselineUnknown = compare(side({ meta: { provenance: rec } }), side({ totals: [1000] }));
  assert.deepEqual(baselineUnknown.json.warnings, ["provenance-unknown:baseline", "legacy-usage-scope"]);
  assert.deepEqual(baselineUnknown.json.routed.provenance, rec);
  assert.equal(baselineUnknown.json.baseline.provenance, null);

  const routedUnknown = compare(side(), side({ totals: [1000], meta: { provenance: rec } }));
  assert.deepEqual(routedUnknown.json.warnings, ["provenance-unknown:routed", "legacy-usage-scope"]);

  // A stored value that is not an object is no record.
  const broken = compare(side({ meta: { provenance: "x" } }), side({ totals: [1000], meta: { provenance: rec } }));
  assert.deepEqual(broken.json.warnings, ["provenance-unknown:routed", "legacy-usage-scope"]);
  assert.equal(broken.json.routed.provenance, null);

  const both = compare(side({ meta: { provenance: rec } }), side({ totals: [1000], meta: { provenance: rec } }));
  assert.deepEqual(both.json.warnings, ["legacy-usage-scope"]);
  for (const res of [baselineUnknown, routedUnknown, both]) assert.deepEqual(verdictOf(res.json), verdictOf(none.json));
  assert.equal(none.json.verdict, "target not set");
  assert.equal(none.json.comparable, true);

  const md = compare(side(), side({ totals: [1000], meta: { provenance: rec } }), ["--format", "md"]);
  assert.ok(md.stdout.includes("Warnings: provenance-unknown:routed, legacy-usage-scope\n"), md.stdout);
});

// A copy of `rec` with some sections, flags or top-level keys replaced.
function changed(rec, { sections = {}, flags = {}, ...top } = {}) {
  return { ...rec, ...top, sections: { ...rec.sections, ...sections }, flags: { ...rec.flags, ...flags } };
}

test("1.6 compare warns provenance-differs, flags-differ and provenance-drift outside the expected set of the mode", () => {
  const rec = freshRecord();
  const h = (c) => c.repeat(16);
  const other = changed(rec, {
    plugin: "9.9.9",
    sections: { ladder: h("0"), rigor: h("1"), score: h("2"), steps: h("3"), prompts: h("4") },
    flags: { archive: true, "score.minRigor": "standard" },
  });
  const routed = side({ meta: { provenance: rec } });
  const baseline = side({ totals: [1000], meta: { provenance: other } });

  // Pinned pair: ladder, rigor and score are expected to differ, and so is score.minRigor.
  const pinned = compare(routed, baseline);
  assert.equal(pinned.status, 0, pinned.stdout);
  assert.deepEqual(pinned.json.warnings, ["provenance-differs:plugin,prompts,steps", "flags-differ:archive", "legacy-usage-scope"]);
  // --unpinned: only score is expected to differ.
  const unpinned = compare(routed, baseline, ["--unpinned"]);
  assert.deepEqual(unpinned.json.warnings, ["baseline-unpinned", "provenance-differs:ladder,plugin,prompts,rigor,steps", "flags-differ:archive", "legacy-usage-scope"]);

  // A section on one side only differs; a flag on one side only differs.
  const extra = changed(rec, { sections: { agents: h("5") }, flags: { "agents.restricted": undefined } });
  delete extra.flags["agents.restricted"];
  const oneSided = compare(side({ meta: { provenance: extra } }), side({ totals: [1000], meta: { provenance: rec } }));
  assert.deepEqual(oneSided.json.warnings, ["provenance-differs:agents", "flags-differ:agents.restricted", "legacy-usage-scope"]);

  // Drift is reported per side, sorted, whatever the other side holds.
  const drifted = { ...rec, drift: ["prompts", "limits"] };
  assert.deepEqual(compare(side({ meta: { provenance: drifted } }), side({ totals: [1000], meta: { provenance: rec } })).json.warnings,
    ["provenance-drift:routed:limits,prompts", "legacy-usage-scope"]);
  assert.deepEqual(compare(side({ meta: { provenance: drifted } }), side({ totals: [1000], meta: { provenance: drifted } })).json.warnings,
    ["provenance-drift:baseline:limits,prompts", "provenance-drift:routed:limits,prompts", "legacy-usage-scope"]);
  assert.deepEqual(compare(side({ meta: { provenance: drifted } }), side({ totals: [1000] })).json.warnings,
    ["provenance-unknown:baseline", "provenance-drift:routed:limits,prompts", "legacy-usage-scope"]);

  // The md output prints the same warnings.
  const md = compare(routed, baseline, ["--format", "md"]).stdout;
  assert.ok(md.includes("Warnings: provenance-differs:plugin,prompts,steps, flags-differ:archive, legacy-usage-scope\n"), md);
});

test("1.6 the expected set comes from the policy of the project that runs compare; a malformed set reads as the default", () => {
  const rec = freshRecord();
  const other = changed(rec, { sections: { ladder: "0".repeat(16), steps: "3".repeat(16) }, flags: { "score.minRigor": "standard" } });
  const baseline = side({ totals: [1000], meta: { provenance: other } });
  const own = compare(side({ meta: { provenance: rec }, policy: { provenance: { expected: { pinned: ["steps"] } } } }), baseline);
  assert.deepEqual(own.json.warnings, ["provenance-differs:ladder", "flags-differ:score.minRigor", "legacy-usage-scope"]);
  const bad = compare(side({ meta: { provenance: rec }, policy: { provenance: { expected: { pinned: "steps" } } } }), baseline);
  assert.deepEqual(bad.json.warnings, ["provenance-differs:steps", "legacy-usage-scope"]);
});

test("1.6 provenance never changes comparable, reasons, dropPercent or the verdict", () => {
  const rec = freshRecord();
  const other = changed(rec, { plugin: "9.9.9", sections: { steps: "3".repeat(16) }, flags: { chrome: false }, drift: ["limits"] });
  const target = { compare: { targetDropPercent: 30 } };
  const cases = [
    [{ policy: target }, { totals: [1000] }],
    [{ policy: { compare: { targetDropPercent: 50 } } }, { totals: [1000] }],
    [{ meta: { outcome: { action: "halt" } } }, { totals: [1000] }],
    [{}, { totals: [1000], meta: { outcome: { action: "halt" } } }],
  ];
  for (const [r, b] of cases) {
    const make = (opts, provenance) => side({ ...opts, meta: { ...(opts.meta ?? {}), ...(provenance ? { provenance } : {}) } });
    const plain = compare(make(r, null), make(b, null));
    const withRec = compare(make(r, rec), make(b, other));
    const oneSided = compare(make(r, rec), make(b, null), ["--unpinned"]);
    const oneSidedPlain = compare(make(r, null), make(b, null), ["--unpinned"]);
    assert.deepEqual(verdictOf(withRec.json), verdictOf(plain.json), JSON.stringify(r));
    assert.deepEqual(verdictOf(oneSided.json), verdictOf(oneSidedPlain.json), JSON.stringify(r));
    assert.ok(withRec.json.warnings.length > plain.json.warnings.length, "the pair with differences does warn");
  }
  assert.equal(compare(side({ policy: target }), side({ totals: [1000] })).json.verdict, "met");
  assert.equal(compare(side({ policy: { compare: { targetDropPercent: 50 } } }), side({ totals: [1000] })).json.verdict, "not met");
});

test("1.3 a run with an override that sets prices records no prices section, and compare gives no provenance-differs:prices", () => {
  const priced = freshRecord({ prices: { usdPerMillionTokens: { opus: 30, sonnet: 6, haiku: 2 } } });
  const plain = freshRecord();
  assert.equal(Object.hasOwn(priced.sections, "prices"), false);
  assert.deepEqual(priced, plain, "a price changes no hash and no flag");
  const otherPrices = freshRecord({ prices: { usdPerMillionTokens: { sonnet: 3 } } });
  const routed = side({ meta: { provenance: priced } });
  const baseline = side({ totals: [1000], meta: { provenance: otherPrices } });
  const res = compare(routed, baseline);
  assert.equal(res.status, 0, res.stdout);
  assert.deepEqual(res.json.warnings, ["legacy-usage-scope"]);
  assert.ok(!res.json.warnings.some((w) => w.includes("prices")));
});

const captureData = "shared/scripts/claude-capture-data.mjs";
const hookFiles = ["hooks/hooks.json", "shared/scripts/step-guard.mjs", "shared/scripts/claude-hook.mjs",
  "shared/scripts/claude-capture-hook.mjs", captureData];
for (const name of [...hookFiles, "shared/scripts/plugin-identity.mjs", "agents/step.md", "skills/grandmaster/rules/steps/os-propose.md"]) {
  test(name + " changes only its independent provenance section and records immutable drift", () => {
    const copy = pluginCopy();
    const project = makeProject();
    const call = (args) => runCopy(copy, project, args);
    assert.equal(call(["init", project.id, "--goal", "fix typo"]).json.action, "run");
    const before = readMetaFile(project).provenance;
    const section = name.startsWith("agents/") ? "agentFiles" : name.includes("/rules/") ? "ruleFiles" : "hookFiles";
    assert.match(before.sections[section], HEX16);
    fs.appendFileSync(path.join(copy.root, name), "\n");
    const after = copyRecord(copy);
    assert.deepEqual(Object.keys(before.sections).filter((key) => before.sections[key] !== after.sections[key]), [section]);
    writeFirstStep(project);
    writeResult(project, { status: "done", note: "proposed" });
    assert.equal(call(["next", project.id]).json.action, "run");
    assert.deepEqual(readMetaFile(project).provenance, { ...before, drift: [section] });
  });
}

test("missing or unreadable hook inputs yield a null hook hash", () => {
  for (const name of hookFiles) {
    const copy = pluginCopy();
    const file = path.join(copy.root, name);
    fs.unlinkSync(file);
    for (const variant of ["missing", "directory"]) {
      if (variant === "directory") fs.mkdirSync(file);
      const project = makeProject();
      const res = runCopy(copy, project, ["init", project.id, "--goal", "fix typo", "--host", "claude", "--provider-mode", "claude"]);
      assert.equal(res.status, 0, res.stderr || res.stdout);
      assert.equal(readMetaFile(project).provenance.sections.hookFiles, null, `${name} (${variant})`);
      if (name === captureData) {
        assert.equal(res.json?.action, "run", res.stdout);
        const warnings = res.stderr.split("\n").filter(line => line.startsWith("Warning: Usage capture preflight."));
        assert.equal(warnings.length, 1, res.stderr);
        assert.match(warnings[0], new RegExp(`Could not check native Claude token capture.*Verify the installed ${PLUGIN.name} plugin`));
        assert.match(warnings[0], /docs\/REFERENCE\.md#accounting-activation-and-rollback/);
      }
    }
  }
});

test("missing Codex usage collector stays advisory and transport-specific", () => {
  const copy = pluginCopy();
  fs.unlinkSync(path.join(copy.root, "shared/scripts/codex-usage.mjs"));
  const claude = makeProject();
  const nativeInit = runCopy(copy, claude, ["init", claude.id, "--goal", "fix typo", "--host", "claude", "--provider-mode", "claude"]);
  assert.equal(nativeInit.status, 0, nativeInit.stderr);
  assert.equal(nativeInit.json?.action, "run", nativeInit.stdout);
  assert.doesNotMatch(nativeInit.stderr, /Codex token capture readiness/);
  const status = runCopy(copy, claude, ["status", claude.id]);
  assert.equal(status.status, 0, status.stderr);
  assert.ok(status.json, status.stdout);

  const codex = makeProject();
  const bin = path.join(codex.base, "bin");
  fs.mkdirSync(bin);
  fs.writeFileSync(path.join(bin, "codex"), "#!/bin/sh\nexit 0\n", { mode: 0o700 });
  const codexInit = run(codex, ["init", codex.id, "--goal", "fix typo", "--host", "codex", "--provider-mode", "codex"], {
    script: copy.route,
    env: { PATH: bin + path.delimiter + process.env.PATH },
  });
  assert.equal(codexInit.status, 0, codexInit.stderr);
  assert.equal(codexInit.json?.action, "run", codexInit.stdout);
  assert.equal(codexInit.stderr, "Warning: Usage capture preflight. Could not check Codex token capture readiness. " +
    `Verify the installed ${PLUGIN.name} plugin. See docs/REFERENCE.md#accounting-activation-and-rollback.\n`);
});
