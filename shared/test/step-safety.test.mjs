import test, { after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { pluginPolicy } from "../scripts/state.mjs";
import { promptText, ruleTail } from "../scripts/flow.mjs";
import { cleanupAll, pluginName, run, writeLog, writeMetaFile, entry, gitInit, gitEnv, commitFiles } from "./helpers.mjs";
import { chains, chainFixture } from "./chains.mjs";
import { safety } from "./step-safety-cases.mjs";

after(cleanupAll);
const policy = pluginPolicy();

for (const step of Object.keys(policy.steps)) {
  test(`${step} carries every shared safety invariant`, () => {
    safety(ruleTail(policy, { chain: "openspec", step }));
  });
}

test("os-propose carries pre-publication planning acceptance", () => {
  const step = "os-propose";
  const text = promptText(policy, step) + "\n\n" + ruleTail(policy, { chain: "openspec", step });
  for (const phrase of ["before", "publication", "pushed branch", "open PR", "PR CI", "external PR comment", "Manual", "local fake Git/GitHub"]) {
    assert.ok(text.includes(phrase), phrase);
  }
});

for (const { id: chain } of chains) {
  for (const byFile of [false, true]) {
    test(`${chain} real dispatch retains safety and planning rules under overrides, byFile=${byFile}`, () => {
      const step = chainFixture(chain).firstStep;
      const options = { policy: { prompts: { byFile, suffix: "Replaced suffix.", [step]: "Replaced planning template." } } };
      const p = chainFixture(chain).makeProject(options);
      const action = (chainFixture(chain).init)(p, "fix typo").json;
      assert.equal(action.action, "run", action.reason);
      assert.equal(action.step, step);
      const text = byFile ? fs.readFileSync(path.join(p.root, action.promptFile), "utf8") : action.prompt;
      safety(text);
      assert.match(text, /Replaced planning template/);
      assert.match(text, /local fake Git\/GitHub/);
      assert.match(text, /PR CI/);
    });
  }
  test(`${chain} real archive action retains safety under overrides`, () => {
    const policy = { agents: { restricted: true, steps: { "os-archive": "custom:archive" } } };
    const p = chainFixture("openspec").makeProject({ policy, proposal: true, specs: 1, tasks: { done: 2, open: 0 }, verify: "Verdict: PASS\nCritical: 0\nWarnings: 0\n" });
    writeLog(p, [entry(1, "os-apply", { template: "os-apply" }), entry(2, "os-verify", { review: { verdict: "PASS", critical: 0, warnings: 0 } })]);
    writeMetaFile(p, { id: "demo", goal: "fix typo", chain, archive: true });
    gitInit(p);
    commitFiles(p, ["README.md"]);
    const action = run(p, ["next", p.id, "--chain", chain], { env: gitEnv(p) }).json;
    assert.equal(action.action, "archive", action.reason);
    assert.equal(action.agent, `${pluginName}:step`);
    safety(action.prompt);
  });
}
