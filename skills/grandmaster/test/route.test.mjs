// Black-box tests of route.mjs through the CLI. route.mjs runs on import and exports nothing.
import test, { after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  cleanupAll, run, init, next, seedRun, writeLog, entry, readLogEntries, readMetaFile, writeMetaFile, writeResult,
  readReportFile, ruleTail,
} from "../../../shared/test/helpers.mjs";
import { makeOpenspecProject, writeArtifacts } from "./openspec-helpers.mjs";

after(cleanupAll);

const PLAIN_GOAL = Array.from({ length: 30 }, (_, i) => `word${i}`).join(" ");

// ---- rigor start level -----------------------------------------------------

test("short goal starts lean; plain and hard goals start standard", () => {
  const lean = makeOpenspecProject();
  assert.equal(init(lean, "fix typo").status, 0);
  assert.equal(readMetaFile(lean).rigor.level, "lean");
  assert.equal(readMetaFile(lean).rigor.by, "goal short");

  const plain = makeOpenspecProject();
  init(plain, PLAIN_GOAL);
  assert.equal(readMetaFile(plain).rigor.level, "standard");

  const hard = makeOpenspecProject();
  init(hard, "refactor the router");
  assert.equal(readMetaFile(hard).rigor.level, "standard");
});

test("--rigor sets the start level", () => {
  const project = makeOpenspecProject();
  init(project, "fix typo", ["--rigor", "thorough"]);
  const meta = readMetaFile(project);
  assert.equal(meta.rigor.level, "thorough");
  assert.equal(meta.rigor.requested, "thorough");
});

test("an array suffix override joins with newlines in a step prompt", () => {
  const project = makeOpenspecProject({ policy: { prompts: { suffix: ["line one", "line two"] } } });
  const res = init(project, "fix typo");
  assert.equal(res.json.action, "run");
  assert.ok(res.json.prompt.endsWith(ruleTail("line one\nline two", { step: "os-propose" })), res.json.prompt);
});

test("a string suffix override that starts with @prompts/ is a file reference in a step prompt", () => {
  const project = makeOpenspecProject({ policy: { prompts: { suffix: "@prompts/advisor.md" } } });
  const res = init(project, "fix typo");
  assert.equal(res.json.action, "run");
  const text = fs.readFileSync(new URL("../../../shared/prompts/advisor.md", import.meta.url), "utf8").trim();
  assert.ok(res.json.prompt.endsWith("\n\n" + ruleTail(text, { step: "os-propose" })), res.json.prompt);
  // Text after any other first character stays literal.
  const literal = makeOpenspecProject({ policy: { prompts: { suffix: "See @prompts/advisor.md" } } });
  assert.ok(init(literal, "fix typo").json.prompt.endsWith("\n\n" + ruleTail("See @prompts/advisor.md", { step: "os-propose" })));
});

test("--rigor with a bad or missing value halts with JSON and writes nothing", () => {
  for (const args of [["--rigor", "foo"], ["--rigor"]]) {
    const project = makeOpenspecProject();
    const res = init(project, "fix typo", args);
    assert.equal(res.status, 1);
    assert.equal(res.json.action, "halt");
    assert.match(res.json.reason, /Invalid --rigor/);
    assert.equal(fs.existsSync(project.agentDir), false);
  }
});

test("a second init without the flag keeps the level", () => {
  const project = makeOpenspecProject();
  init(project, "fix typo", ["--rigor", "thorough"]);
  writeLog(project, []);
  const res = run(project, ["init", project.id]);
  assert.equal(res.status, 0);
  assert.equal(readMetaFile(project).rigor.level, "thorough");
});

test("--rigor lean on resume does not lower standard", () => {
  const project = makeOpenspecProject();
  init(project, PLAIN_GOAL);
  writeLog(project, []);
  run(project, ["init", project.id, "--rigor", "lean"]);
  const meta = readMetaFile(project);
  assert.equal(meta.rigor.level, "standard");
  assert.equal(meta.rigor.requested, "lean");
  // A higher request on resume raises both.
  writeLog(project, []);
  run(project, ["init", project.id, "--rigor", "thorough"]);
  assert.equal(readMetaFile(project).rigor.level, "thorough");
  writeLog(project, []);
  run(project, ["init", project.id, "--rigor", "lean"]);
  assert.equal(readMetaFile(project).rigor.requested, "thorough");
  assert.equal(readMetaFile(project).rigor.level, "thorough");
});

test("init keeps every stored meta field", () => {
  const project = makeOpenspecProject();
  init(project, "fix typo");
  writeLog(project, []);
  const meta = readMetaFile(project);
  meta.baseSha = "a".repeat(40);
  meta.custom = { x: 1 };
  writeMetaFile(project, meta);
  run(project, ["init", project.id]);
  const after = readMetaFile(project);
  assert.equal(after.custom.x, 1);
  assert.equal(after.baseSha, "a".repeat(40));
});

// ---- rigor raising inputs --------------------------------------------------

test("one failed step raises rigor to standard, three to thorough", () => {
  const one = makeOpenspecProject({ proposal: true, specs: 1, tasks: { open: 1 } });
  seedRun(one, [entry(1, "os-propose"), entry(2, "os-apply", { ok: false, verified: false })]);
  init(one, "fix typo");
  assert.equal(readMetaFile(one).rigor.level, "standard");
  assert.match(readMetaFile(one).rigor.by, /failed steps 1/);

  const three = makeOpenspecProject({ proposal: true, specs: 1, tasks: { open: 1 } });
  seedRun(three, [
    entry(1, "os-propose"),
    entry(2, "os-apply", { ok: false }),
    entry(3, "os-apply", { ok: false }),
    entry(4, "os-apply", { ok: false }),
  ]);
  init(three, "fix typo");
  assert.equal(readMetaFile(three).rigor.level, "thorough");
});

test("rigor never falls: the stored level wins over a lower input", () => {
  const project = makeOpenspecProject();
  init(project, "fix typo");
  writeLog(project, []);
  const meta = readMetaFile(project);
  meta.rigor.level = "thorough";
  writeMetaFile(project, meta);
  next(project);
  assert.equal(readMetaFile(project).rigor.level, "thorough");
});

test("a stored rigor with an unknown level is ignored", () => {
  const project = makeOpenspecProject();
  init(project, "fix typo");
  writeLog(project, []);
  const meta = readMetaFile(project);
  meta.rigor = { level: "bogus", requested: "bogus" };
  writeMetaFile(project, meta);
  const res = next(project);
  assert.equal(res.status, 0);
  assert.equal(readMetaFile(project).rigor.level, "lean");
});

// ---- budget ----------------------------------------------------------------

test("step budget differs per level: 12, 19, 24", () => {
  const cases = [
    { goal: "fix typo", extra: [], budget: 12 },
    { goal: PLAIN_GOAL, extra: [], budget: 19 },
    { goal: "fix typo", extra: ["--rigor", "thorough"], budget: 24 },
  ];
  for (const { goal, extra, budget } of cases) {
    const project = makeOpenspecProject();
    seedRun(project, Array.from({ length: budget }, (_, i) => entry(i + 1, "os-propose")));
    const res = init(project, goal, extra);
    assert.equal(res.json.action, "halt", `budget ${budget}`);
    assert.match(res.json.reason, new RegExp(`Step budget ${budget} spent`));
  }
  // One entry fewer still runs.
  const project = makeOpenspecProject();
  seedRun(project, Array.from({ length: 11 }, (_, i) => entry(i + 1, "os-propose")));
  assert.equal(init(project, "fix typo").json.action, "run");
});

test("an override that drives the budget below 1 still gives a positive budget", () => {
  const project = makeOpenspecProject({ policy: { limits: { maxTotalSteps: 2 } } });
  const res = init(project, "fix typo");
  assert.equal(res.json.action, "run");
});

// ---- malformed input -------------------------------------------------------

test("init halts with JSON and preserves malformed or non-object metadata", () => {
  for (const [content, reason] of [["[]", "Expected a JSON object"], ["5", "Expected a JSON object"], ["not json", "Invalid JSON"]]) {
    const project = makeOpenspecProject();
    const file = path.join(project.agentDir, "meta.json");
    writeMetaFile(project, content);
    const before = fs.readFileSync(file);
    const res = init(project, "fix typo");
    assert.equal(res.status, 1, res.stdout);
    assert.equal(res.json.action, "halt");
    assert.ok(res.json.reason.includes(`${file}: ${reason}`), res.stdout);
    assert.equal(res.stderr, "");
    assert.deepEqual(fs.readFileSync(file), before);
  }
});

test("a malformed rigor policy block gives a JSON halt, not a stack trace", () => {
  const project = makeOpenspecProject({ policy: { rigor: { levels: "lean" } } });
  const res = init(project, "fix typo");
  assert.equal(res.status, 1);
  assert.equal(res.json.action, "halt");
  assert.match(res.json.reason, /^Router error:/);
  assert.equal(res.stderr, "");
});

test("report and status show the rigor level", () => {
  const project = makeOpenspecProject();
  init(project, "fix typo");
  const status = run(project, ["status", project.id, "--report"]);
  assert.equal(status.json.rigor, "lean");
  const report = fs.readFileSync(path.join(project.agentDir, "report.md"), "utf8");
  assert.match(report, /^Rigor: lean \(goal short\)$/m);
});

// ---- signals ---------------------------------------------------------------

// A run whose first step answered with the given signals.
function proposeWithSignals(signals, goal = "fix typo") {
  const project = makeOpenspecProject();
  init(project, goal);
  writeArtifacts(project, { proposal: true, specs: 1, tasks: { open: 1 } });
  writeResult(project, { status: "done", note: "proposed", ...(signals === undefined ? {} : { signals }) });
  return project;
}

test("signals keep known keys and drop the rest", () => {
  const project = proposeWithSignals({ foo: 1, rigor: "thorough", needsHuman: "  two\n words  " });
  const res = next(project);
  assert.equal(res.status, 0);
  const first = readLogEntries(project)[0];
  assert.deepEqual(first.signals, { rigor: "thorough", needsHuman: "two words" });
});

test("bad signal values are dropped or cut", () => {
  const cases = [
    [{ rigor: 3 }, undefined],
    [{ rigor: "extreme" }, undefined],
    [["rigor", "thorough"], undefined],
    ["thorough", undefined],
    [{ needsHuman: "" }, undefined],
    [{ needsHuman: false }, undefined],
    [{ needsHuman: { text: "x" } }, undefined],
  ];
  for (const [signals] of cases) {
    const project = proposeWithSignals(signals);
    const res = next(project);
    assert.equal(res.status, 0, JSON.stringify(signals));
    assert.equal(readLogEntries(project)[0].signals, undefined, JSON.stringify(signals));
    assert.equal(readMetaFile(project).rigor.level, "lean", JSON.stringify(signals));
  }
  // An oversized needsHuman is cut, and true becomes a generic text.
  const long = proposeWithSignals({ needsHuman: "x".repeat(2000) });
  next(long);
  const text = readLogEntries(long)[0].signals.needsHuman;
  assert.ok(text.length > 0 && text.length <= 300);
  const flag = proposeWithSignals({ needsHuman: true });
  next(flag);
  assert.match(readLogEntries(flag)[0].signals.needsHuman, /asked for a human/);
});

test("run.jsonl holds no raw signals", () => {
  const project = proposeWithSignals({ foo: "bar", rigor: "standard" });
  next(project);
  const first = readLogEntries(project)[0];
  assert.equal(first.result.signals, undefined);
  assert.equal(fs.readFileSync(path.join(project.agentDir, "run.jsonl"), "utf8").includes('"foo"'), false);
});

test("signals.rigor raises the level; a lower value changes nothing", () => {
  const up = proposeWithSignals({ rigor: "thorough" });
  next(up);
  assert.equal(readMetaFile(up).rigor.level, "thorough");
  assert.match(readMetaFile(up).rigor.by, /signals/);

  const same = proposeWithSignals({ rigor: "lean" }, PLAIN_GOAL);
  next(same);
  assert.equal(readMetaFile(same).rigor.level, "standard");
});

test("signals.needsHuman halts once with a report and the ack lives on the log entry", () => {
  const project = makeOpenspecProject();
  init(project, "fix typo");
  writeResult(project, { status: "blocked", note: "no evidence", signals: { needsHuman: "Which database?" } });
  const halt = next(project);
  assert.equal(halt.status, 0);
  assert.equal(halt.json.action, "halt");
  assert.match(halt.json.reason, /needs a human: Which database\?/);
  assert.equal(halt.json.report, path.relative(project.root, path.join(project.agentDir, "report.md")));
  assert.match(readReportFile(project), /needs a human/);
  const first = readLogEntries(project)[0];
  assert.equal(first.needsHumanAck, true);
  assert.equal("needsHumanAck" in readMetaFile(project), false);

  // The same entry does not halt again; the blocked step counted as a failed attempt.
  const resumed = run(project, ["init", project.id]);
  assert.equal(resumed.json.action, "run");
  assert.equal(resumed.json.step, "os-propose");
  assert.equal(resumed.json.n, 2);
  assert.match(resumed.json.reason, /1 failed attempt/);
});

test("a RESULT without signals behaves as before", () => {
  const project = proposeWithSignals(undefined);
  const res = next(project);
  assert.equal(res.json.action, "run");
  assert.equal(readLogEntries(project)[0].signals, undefined);
  assert.equal(readLogEntries(project)[0].needsHumanAck, undefined);
});

// ---- init flags ------------------------------------------------------------

test("a goal that starts with -- is stored verbatim", () => {
  const project = makeOpenspecProject();
  assert.equal(init(project, "--verbose flag should print timings").status, 0);
  assert.equal(readMetaFile(project).goal, "--verbose flag should print timings");
});

test("an unquoted goal halts at init, names the leftover words and writes nothing", () => {
  for (const args of [
    ["--goal", "fix", "the", "bug"],
    ["--goal", "fix", "the", "--rigor", "standard"],
    ["--goal", "fix", "--_", "the", "bug"],
    ["--rigor", "standard", "extra", "--goal", "fix"],
  ]) {
    const project = makeOpenspecProject();
    const res = run(project, ["init", project.id, ...args]);
    assert.equal(res.status, 1);
    assert.equal(res.json.action, "halt");
    assert.match(res.json.reason, /Unexpected argument\(s\) after the flags: .*Quote the goal: --goal "<text>"\. Nothing was written\./);
    assert.equal(fs.existsSync(project.agentDir), false);
  }
  const project = makeOpenspecProject();
  const res = run(project, ["init", project.id, "--goal", "fix", "the", "bug"]);
  assert.match(res.json.reason, /flags: the bug\./);
});

test("an argument with no flag name is a leftover word and swallows no word after it", () => {
  for (const [args, words] of [
    [["--goal", "fix", "--_", "the", "bug"], "--_ the bug"],
    [["--goal", "fix", "--", "the", "bug"], "-- the bug"],
    [["--goal", "fix", "--=x", "the"], "--=x the"],
    [["--goal", "fix", "--_=x", "the"], "--_=x the"],
  ]) {
    const project = makeOpenspecProject();
    const res = run(project, ["init", project.id, ...args]);
    assert.equal(res.status, 1);
    assert.ok(res.json.reason.startsWith(`Unexpected argument(s) after the flags: ${words}. `), res.json.reason);
    assert.equal(fs.existsSync(project.agentDir), false);
  }
});

test("CLI usage lists the host and provider-mode choices", () => {
  const res = run(makeOpenspecProject(), []);
  assert.equal(res.status, 1);
  assert.match(res.json.reason, /\[--host claude\|codex\]/);
  assert.match(res.json.reason, /next <change-id> \[--agent-id <id>\]/);
  assert.match(res.json.reason, /\[--provider-mode claude\|codex\|split\]/);
});

test("a flag init does not read halts at init, is named and writes nothing", () => {
  for (const [args, names] of [
    [["--gaol", "fix the bug"], "--gaol"],
    [["--goal", "fix", "--report"], "--report"],
    [["--goal", "fix", "--chrome", "false"], "--chrome"],
    [["--goal", "fix", "--__proto__", "the", "--constructor", "bug"], "--__proto__, --constructor"],
  ]) {
    const project = makeOpenspecProject();
    const res = run(project, ["init", project.id, ...args]);
    assert.equal(res.status, 1);
    assert.equal(res.json.action, "halt");
    assert.ok(res.json.reason.startsWith(`Unknown flag(s) for init: ${names}. init reads: --goal, --rigor, --archive, --chain, --host, --provider-mode, --pr-comment. Nothing was written.`), res.json.reason);
    assert.equal(fs.existsSync(project.agentDir), false);
  }
});

test("--goal=<text> stores the text after the first =", () => {
  const project = makeOpenspecProject();
  assert.equal(run(project, ["init", project.id, "--goal=--retries=3 should back off", "--rigor=standard", "--archive=false"]).status, 0);
  const meta = readMetaFile(project);
  assert.equal(meta.goal, "--retries=3 should back off");
  assert.equal(meta.rigor.level, "standard");
  assert.notEqual(meta.archive, true);
});

test("--goal=<text> takes no following word: an unquoted rest halts and an empty value keeps the stored goal", () => {
  const project = makeOpenspecProject();
  const res = run(project, ["init", project.id, "--goal=fix", "the", "bug"]);
  assert.equal(res.status, 1);
  assert.match(res.json.reason, /Unexpected argument\(s\) after the flags: the bug\./);
  assert.equal(fs.existsSync(project.agentDir), false);
  init(project, "first goal");
  writeLog(project, []);
  assert.equal(run(project, ["init", project.id, "--goal="]).status, 0);
  assert.equal(readMetaFile(project).goal, "first goal");
});

test("the --key=value form works for the other commands", () => {
  const project = makeOpenspecProject();
  init(project, "fix typo");
  writeLog(project, [entry(1, "os-propose", { result: { status: "done" } })]);
  const res = run(project, ["usage", project.id, "1", "--tokens=5"]);
  assert.equal(res.json.attached, true);
  assert.equal(res.json.usage.totalTokens, 5);
  assert.equal(run(project, ["status", project.id, "--chain=nope"]).status, 1);
});

test("a quoted goal followed by another flag still works", () => {
  const project = makeOpenspecProject();
  assert.equal(init(project, "fix the bug", ["--rigor", "standard"]).status, 0);
  assert.equal(readMetaFile(project).goal, "fix the bug");
  assert.equal(readMetaFile(project).rigor.level, "standard");
});

test("a bare or empty --goal on a resume keeps the stored goal", () => {
  const project = makeOpenspecProject();
  init(project, "first goal");
  writeLog(project, []);
  assert.equal(run(project, ["init", project.id, "--goal"]).status, 0);
  assert.equal(readMetaFile(project).goal, "first goal");
  writeLog(project, []);
  assert.equal(init(project, "").status, 0);
  assert.equal(readMetaFile(project).goal, "first goal");
});

test("--goal --archive stores --archive as the goal and leaves archive off", () => {
  const project = makeOpenspecProject();
  assert.equal(run(project, ["init", project.id, "--goal", "--archive"]).status, 0);
  const meta = readMetaFile(project);
  assert.equal(meta.goal, "--archive");
  assert.notEqual(meta.archive, true);
});

test("the leftover-word halt applies to the openspec chain too", () => {
  const project = makeOpenspecProject();
  const res = run(project, ["init", project.id, "--chain", "openspec", "--goal", "fix", "the", "bug"]);
  assert.equal(res.status, 1);
  assert.match(res.json.reason, /Unexpected argument\(s\) after the flags: the bug\./);
  assert.equal(fs.existsSync(project.agentDir), false);
});

test("the --key=value form works for the openspec chain", () => {
  const project = makeOpenspecProject();
  assert.equal(run(project, ["init", project.id, "--chain=openspec", "--goal=fix the bug"]).status, 0);
  assert.equal(readMetaFile(project).chain, "openspec");
});
