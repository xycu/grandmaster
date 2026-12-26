// OpenSpec chain, Phase 4 (ADR-013 D5): the archive branch of a run started with --archive (the pre-archive commit of
// openspec/changes/<id>/ and the os-archive action) and the read-only commands verify-archive, compare, status and risk
// on OpenSpec runs, live or archived. The move itself is simulated; the router never runs the openspec CLI.
import test, { after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  claudeEnv, cleanupAll, run, git, gitAvailable, gitEnv, gitInit, commitFiles, writeLog, writeMetaFile, readMetaFile, readLogEntries,
  readReportFile, entry, ruleTail, writeOverride, writeResult, preUpgradeDispatch,
} from "../../../shared/test/helpers.mjs";
import { boundClaudeFixture, collectInput } from "../../../shared/test/claude-helpers.mjs";
import { snapshot } from "../../../shared/test/run-state-cases.mjs";
import { DATED_CHANGE, makeOpenspecProject, writeArtifacts, writeVerify, moveToArchive } from "./openspec-helpers.mjs";
import { pluginPolicy } from "../../../shared/scripts/state.mjs";
import { removeTree } from "../../../shared/scripts/remove-tree.mjs";

after(cleanupAll);

const SKILL_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const POLICY = pluginPolicy();
const MESSAGE = (id) => `chore(${id}): commit change folder before archive`;
const PASS = "Verdict: PASS\nCritical: 0\nWarnings: 0\n\n## Critical\n\n## Warnings\n";
const TICKED = { proposal: true, specs: 1, tasks: { done: 2, open: 0 } };
const noGit = !gitAvailable() && "git is not available";

test("the archive prompt quotes error code/message and an optional diagnostic fix", () => {
  const prompt = fs.readFileSync(path.join(SKILL_DIR, "prompts/os-archive.md"), "utf8");
  const errorRule = prompt.split("\n").find((line) => line.includes("command exits non-zero"));
  assert.match(errorRule, /status `blocked` and `signals\.needsHuman`/);
  assert.match(errorRule, /`code` and `message` of each error, plus its `fix` when supplied/);
});

// The local date, as `openspec archive` names its folder.
function today() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

// A finished OpenSpec run in a git repository: every task ticked, a PASS verify.md, a log that ends in a verified
// os-verify, meta.json with chain openspec (and the archive flag unless `archive` is false), one base commit.
function finishedRun({ id = "demo", archive = true, artifacts = TICKED, verify = PASS, policy = null, nest = null } = {}) {
  const project = makeOpenspecProject({ id, policy, nest, ...artifacts, verify });
  writeLog(project, [entry(1, "os-apply", { template: "os-apply" }), entry(2, "os-verify", { review: { verdict: "PASS", critical: 0, warnings: 0 } })]);
  writeMetaFile(project, { id, goal: "Add a thing", chain: "openspec", ...(archive ? { archive: true } : {}) });
  gitInit(project);
  commitFiles(project, ["README.md"]);
  return project;
}

const rel = (project) => path.relative(project.base, project.changeDir).split(path.sep).join("/");
const nextIn = (project) => run(project, ["next", project.id], { env: gitEnv(project) });
const commitCount = (project) => Number(git(project, ["rev-list", "--count", "HEAD"]));
const showNames = (project) => git(project, ["-c", "core.quotePath=false", "show", "--name-only", "--format=", "HEAD"]).split("\n").filter(Boolean);
const folderStatus = (project) => git(project, ["status", "--porcelain", "--", rel(project)]);
const blob = (project, file) => git(project, ["show", `HEAD:${rel(project)}/${file}`]);
const onDisk = (project, file) => fs.readFileSync(path.join(project.changeDir, file), "utf8").trim();

// ---- archive branch -------------------------------------------------------------

test("PASS with --archive commits only openspec/changes/<id>/ and returns the os-archive action", { skip: noGit }, () => {
  const project = finishedRun();
  const earliest = today();
  const res = nextIn(project);
  const latest = today();
  assert.equal(res.status, 0, res.stdout + res.stderr);
  const j = res.json;
  assert.equal(j.action, "archive");
  assert.ok([earliest, latest].some((day) => j.archivePath === `openspec/changes/archive/${day}-demo`), j.archivePath);
  assert.match(j.commit, /^[0-9a-f]{7,}$/);
  assert.deepEqual(j.ignored, []);
  assert.equal(j.report, "openspec/changes/demo/orchestrate/report.md");
  assert.deepEqual(j.summary, { reason: "OpenSpec verify PASS", manualPending: [], steps: 2 });
  // The os-archive template at the tier of steps["os-archive"].
  const tier = POLICY.steps["os-archive"].baseTier;
  assert.equal(j.model, POLICY.ladder[tier].model);
  assert.equal(j.effort, POLICY.ladder[tier].effort);
  assert.match(j.reason, new RegExp(`^run done; committed [0-9a-f]+; tier ${tier} `));
  assert.ok(j.prompt.startsWith("Archive the OpenSpec change demo with the OpenSpec CLI.\n"), j.prompt.slice(0, 200));
  assert.ok(j.prompt.includes("`openspec archive demo --yes --json`"));
  assert.equal(j.prompt.includes("{id}"), false);
  assert.ok(j.prompt.endsWith("\n\n" + ruleTail(POLICY.prompts.suffix, { chain: "openspec", step: "os-archive" })));
  assert.equal(j.resultFile, undefined);
  // The commit holds only the change folder, and the folder is clean.
  assert.equal(git(project, ["log", "-1", "--format=%s"]), MESSAGE("demo"));
  assert.equal(commitCount(project), 2);
  const names = showNames(project);
  assert.ok(names.every((n) => n.startsWith("openspec/changes/demo/")), names.join(", "));
  for (const f of ["tasks.md", "proposal.md", "orchestrate/verify.md", "orchestrate/report.md", "orchestrate/meta.json", "orchestrate/run.jsonl"]) {
    assert.ok(names.includes(`openspec/changes/demo/${f}`), f);
  }
  assert.equal(folderStatus(project), "");
  // The report names the CLI archive; the run is written as done and gets no log entry for the archive.
  assert.match(readReportFile(project), /^Archive: requested - `openspec archive demo --yes --json` runs after this report was written; see the commit "chore\(archive\): close demo"$/m);
  assert.equal(readMetaFile(project).outcome.action, "done");
  assert.equal(readLogEntries(project).length, 2);
  // A second call makes no new commit.
  const again = nextIn(project);
  assert.equal(again.json.action, "archive");
  assert.equal(again.json.commit, null);
  assert.equal(commitCount(project), 2);
});

test("an open task row never reaches the archive: it routes to os-apply and makes no commit", { skip: noGit }, () => {
  // The archive branch halts on an open row too, but D4 routes an open row to os-apply before any verdict is read,
  // so through the CLI the guard shows as no archive action and no commit.
  const project = finishedRun({ artifacts: { proposal: true, specs: 1, tasks: { done: 1, open: 1 } } });
  const res = nextIn(project);
  assert.equal(res.json.action, "run", res.stdout);
  assert.equal(res.json.step, "os-apply");
  assert.equal(commitCount(project), 1);
});

test("an existing archive target halts before the commit with committed false", { skip: noGit }, () => {
  const project = finishedRun({ id: DATED_CHANGE });
  const target = `openspec/changes/archive/${DATED_CHANGE}`;
  fs.mkdirSync(path.join(project.root, target), { recursive: true });
  const res = nextIn(project);
  assert.equal(res.json.action, "halt", res.stdout);
  assert.equal(res.json.reason, `Archive destination ${target} already exists; openspec archive would refuse it (archive_target_exists). Needs a human. Nothing was committed.`);
  assert.equal(res.json.committed, false);
  assert.equal(res.json.archive, "skipped: run halted");
  assert.equal(commitCount(project), 1);
  git(project, ["diff", "--cached", "--quiet"]);
  assert.equal(readMetaFile(project).outcome.action, "halt");
  assert.match(readReportFile(project), /^Archive: not run \(run halted\)$/m);
});

// ---- the guards around the pre-archive commit -------------------------------------

function writeHook(project, name, script) {
  const dir = path.join(project.base, ".git/hooks");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, name), `#!/bin/sh\n${script}\n`, { mode: 0o755 });
}

// The halt is printed by out() only: the committed report.md and meta.json are what is on disk.
function assertFilesAsCommitted(project) {
  assert.equal(onDisk(project, "orchestrate/report.md"), blob(project, "orchestrate/report.md"));
  assert.equal(onDisk(project, "orchestrate/meta.json"), blob(project, "orchestrate/meta.json"));
}

test("kind A: a staged file halts before the commit and the run is written as halted", { skip: noGit }, () => {
  const project = finishedRun();
  fs.writeFileSync(path.join(project.base, "extra.txt"), "x\n");
  git(project, ["add", "extra.txt"]);
  const res = nextIn(project);
  assert.equal(res.status, 0);
  assert.equal(res.json.action, "halt");
  assert.match(res.json.reason, /staged changes: extra\.txt/);
  assert.equal(res.json.committed, false);
  assert.equal(res.json.archive, "skipped: run halted");
  assert.equal(readMetaFile(project).outcome.action, "halt");
  assert.equal(commitCount(project), 1);
  assert.match(readReportFile(project), /^Archive: not run \(run halted\)$/m);
  assert.equal(git(project, ["diff", "--cached", "--name-only"]), "extra.txt");
});

test("a detached HEAD halts before the commit", { skip: noGit }, () => {
  const project = finishedRun();
  git(project, ["checkout", "-q", "--detach"]);
  const res = nextIn(project);
  assert.equal(res.json.action, "halt");
  assert.match(res.json.reason, /detached/);
  assert.equal(res.json.committed, false);
  assert.equal(commitCount(project), 1);
});

test("a merge in progress halts before the commit", { skip: noGit }, () => {
  const project = finishedRun();
  fs.writeFileSync(path.join(project.base, ".git/MERGE_HEAD"), `${git(project, ["rev-parse", "HEAD"])}\n`);
  const res = nextIn(project);
  assert.equal(res.json.action, "halt");
  assert.match(res.json.reason, /MERGE_HEAD/);
  assert.equal(res.json.archive, "skipped: run halted");
  assert.equal(commitCount(project), 1);
});

test("markerless unmerged entries halt before the archive commit", { skip: noGit }, () => {
  const project = finishedRun();
  const file = path.join(project.base, "conflict.txt");
  fs.writeFileSync(file, "conflicting version\n");
  const ours = git(project, ["rev-parse", "HEAD:README.md"]);
  const theirs = git(project, ["hash-object", "-w", file]);
  const conflict = spawnSync("git", ["update-index", "--index-info"], {
    cwd: project.base, env: gitEnv(project), encoding: "utf8",
    input: `100644 ${ours} 2\tconflict.txt\n100644 ${theirs} 3\tconflict.txt\n`,
  });
  assert.equal(conflict.status, 0, conflict.stderr);
  const index = path.join(project.base, ".git/index");
  const before = fs.readFileSync(index);
  const res = nextIn(project);
  assert.equal(res.json.action, "halt", res.stdout);
  assert.match(res.json.reason, /index holds unmerged entries/);
  assert.equal(res.json.committed, false);
  assert.equal(res.json.archive, "skipped: run halted");
  assert.deepEqual(fs.readFileSync(index), before);
  assert.equal(commitCount(project), 1);
});

test("kind C: a failing pre-commit hook halts with its output, nothing staged, outcome stays done", { skip: noGit }, () => {
  const project = finishedRun();
  writeHook(project, "pre-commit", "echo 'hook says no' >&2\nexit 1");
  const res = nextIn(project);
  assert.equal(res.status, 0);
  assert.equal(res.json.action, "halt");
  assert.match(res.json.reason, /git commit failed: .*hook says no/);
  assert.match(res.json.reason, /Nothing was committed/);
  assert.equal(res.json.committed, false);
  assert.equal(res.json.archive, "skipped: pre-archive commit failed");
  assert.equal(res.json.report, `${rel(project)}/orchestrate/report.md`);
  git(project, ["diff", "--cached", "--quiet"]);
  assert.equal(commitCount(project), 1);
  assert.equal(readMetaFile(project).outcome.action, "done");
  assert.match(readReportFile(project), /^Archive: requested/m);
});

// A directory with a `git` that sleeps when it sees `sleepOn` in its arguments (every call when null) and otherwise runs the real git.
function fakeGitBin(sleepOn) {
  const real = spawnSync("sh", ["-c", "command -v git"], { encoding: "utf8" }).stdout.trim();
  const bin = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), "as-fakegit-"));
  const guard = sleepOn === null ? "exec sleep 5" : `case " $* " in *" ${sleepOn} "*) exec sleep 5;; esac\nexec "${real}" "$@"`;
  fs.writeFileSync(path.join(bin, "git"), `#!/bin/sh\n${guard}\n`, { mode: 0o755 });
  return bin;
}

test("a git commit that times out halts as kind C and names the timeout", { skip: noGit }, () => {
  const project = finishedRun({ policy: { archive: { gitTimeoutMs: 400 } } });
  const bin = fakeGitBin("commit");
  try {
    const res = run(project, ["next", project.id], { env: { ...gitEnv(project), PATH: `${bin}${path.delimiter}${process.env.PATH}` } });
    assert.equal(res.status, 0, res.stdout + res.stderr);
    assert.equal(res.json.action, "halt");
    assert.match(res.json.reason, /git commit failed/);
    assert.match(res.json.reason, /git timed out after 400 ms; a hook child may still run and an index\.lock may remain/);
    assert.match(res.json.reason, /Nothing was committed/);
    assert.equal(res.json.committed, false);
    assert.equal(res.json.archive, "skipped: pre-archive commit failed");
    assert.equal(commitCount(project), 1);
    git(project, ["diff", "--cached", "--quiet"]);
  } finally {
    removeTree(bin);
  }
});

// A directory with a `git` that runs the real git, except that the first `rev-parse HEAD` after a `commit` fails.
function gitLosingHash() {
  const real = spawnSync("sh", ["-c", "command -v git"], { encoding: "utf8" }).stdout.trim();
  const bin = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), "as-nohash-"));
  const mark = path.join(bin, "committed");
  fs.writeFileSync(path.join(bin, "git"), [
    "#!/bin/sh",
    `case " $* " in`,
    `  *" commit -m "*) "${real}" "$@"; code=$?; [ $code -eq 0 ] && : > "${mark}"; exit $code;;`,
    `  *" rev-parse HEAD ") if [ -e "${mark}" ]; then rm "${mark}"; echo "fatal: lost" >&2; exit 128; fi;;`,
    "esac",
    `exec "${real}" "$@"`,
    "",
  ].join("\n"), { mode: 0o755 });
  return bin;
}

test("a commit whose hash cannot be read: the archive action keeps the label HEAD, and a late usage figure is kept", { skip: noGit || process.platform === "win32" }, () => {
  const project = finishedRun();
  const bin = gitLosingHash();
  const env = { ...gitEnv(project), PATH: `${bin}${path.delimiter}${process.env.PATH}` };
  try {
    const res = run(project, ["next", project.id], { env });
    assert.equal(res.json.action, "archive", res.stdout);
    assert.equal(res.json.commit, "HEAD");
    assert.match(res.json.reason, /committed HEAD/);
    assert.equal(commitCount(project), 2);
    // The usage commit exists although its hash is unknown, so the figure must not be rolled back.
    const late = run(project, ["usage", project.id, "2", "--tokens", "1200"], { env });
    assert.equal(late.status, 0, late.stdout + late.stderr);
    assert.equal(late.json.attached, true);
    assert.equal(late.json.commit, null);
    assert.equal(commitCount(project), 3);
    assert.equal(folderStatus(project), "");
    assert.equal(readLogEntries(project)[1].usage.totalTokens, 1200);
  } finally {
    removeTree(bin);
  }
});

test("a git that times out is reported as a timeout, not as a missing work tree, at init and at done", { skip: noGit }, () => {
  const project = finishedRun({ policy: { archive: { gitTimeoutMs: 300 } } });
  const bin = fakeGitBin(null);
  const env = { ...gitEnv(project), PATH: `${bin}${path.delimiter}${process.env.PATH}` };
  try {
    const atDone = run(project, ["next", project.id], { env });
    assert.equal(atDone.json.action, "halt");
    assert.match(atDone.json.reason, /git timed out after 300 ms while checking/);
    assert.doesNotMatch(atDone.json.reason, /is not one/);
    assert.equal(atDone.json.committed, false);
    const atInit = run(project, ["init", project.id, "--goal", "x", "--archive"], { env });
    assert.equal(atInit.status, 1);
    assert.match(atInit.json.reason, /git timed out after 300 ms while checking/);
    assert.match(atInit.json.reason, /Nothing was written/);
  } finally {
    removeTree(bin);
  }
});

test("a missing git is reported as such, not as a missing work tree, at init and at done", { skip: noGit }, () => {
  const project = finishedRun();
  const bin = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), "as-nogit-"));
  const env = { ...gitEnv(project), PATH: bin };
  try {
    const atDone = run(project, ["next", project.id], { env });
    assert.equal(atDone.json.action, "halt");
    assert.match(atDone.json.reason, /git could not be run: .*ENOENT/);
    assert.doesNotMatch(atDone.json.reason, /is not one/);
    assert.equal(atDone.json.committed, false);
    const atInit = run(project, ["init", project.id, "--goal", "x", "--archive"], { env });
    assert.equal(atInit.status, 1);
    assert.match(atInit.json.reason, /git could not be run: .*ENOENT/);
  } finally {
    removeTree(bin);
  }
});

test("kind C: a report.md that cannot be written halts before git add; nothing staged, no commit", { skip: noGit }, () => {
  const project = finishedRun();
  // A directory where the report goes makes writeFileSync fail.
  fs.mkdirSync(path.join(project.agentDir, "report.md"), { recursive: true });
  const res = nextIn(project);
  assert.equal(res.status, 0);
  assert.equal(res.json.action, "halt");
  assert.match(res.json.reason, /report\.md was not written: .*(EISDIR|directory)/i);
  assert.match(res.json.reason, /Nothing was committed/);
  assert.equal(res.json.committed, false);
  assert.equal(res.json.archive, "skipped: pre-archive commit failed");
  assert.equal(commitCount(project), 1);
  git(project, ["diff", "--cached", "--quiet"]);
  assert.equal(readMetaFile(project).outcome.action, "done");
});

test("kind D: a post-commit hook that dirties the folder halts, names the path, writes nothing, and a repeat passes", { skip: noGit }, () => {
  const project = finishedRun();
  writeHook(project, "post-commit", `touch ${rel(project)}/stray.txt`);
  const res = nextIn(project);
  assert.equal(res.json.action, "halt");
  assert.match(res.json.reason, /not clean after the commit: .*stray\.txt/);
  assert.equal(res.json.committed, true);
  assert.equal(res.json.archive, "skipped: pre-archive commit exists; run not archived");
  assert.match(res.json.reason, /post-commit check 2\) is not repeated/);
  assert.equal(readMetaFile(project).outcome.action, "done");
  assertFilesAsCommitted(project);
  assert.equal(commitCount(project), 2);
  fs.rmSync(path.join(project.changeDir, "stray.txt"));
  const again = nextIn(project);
  assert.equal(again.json.action, "archive");
  assert.equal(commitCount(project), 2);
});

test("kind D: a pre-commit hook that stages another file halts after the commit and names it", { skip: noGit }, () => {
  const project = finishedRun();
  writeHook(project, "pre-commit", "echo x > hooked.txt\ngit add hooked.txt");
  const res = nextIn(project);
  assert.equal(res.json.action, "halt");
  assert.match(res.json.reason, /hooked\.txt/);
  assert.match(res.json.reason, /commit exists, is local/);
  assert.equal(res.json.committed, true);
  assert.equal(res.json.archive, "skipped: pre-archive commit exists; run not archived");
  assert.equal(res.json.report, `${rel(project)}/orchestrate/report.md`);
  assert.equal(commitCount(project), 2);
  assertFilesAsCommitted(project);
});

test("kind D: a commit that holds an extra path is caught even when the index ends clean", { skip: noGit }, () => {
  const project = finishedRun();
  writeHook(project, "pre-commit", "echo x > hooked.txt\ngit add hooked.txt");
  writeHook(project, "post-commit", "git reset -q");
  const res = nextIn(project);
  assert.equal(res.json.action, "halt");
  assert.match(res.json.reason, /outside openspec\/changes\/demo/);
  assert.match(res.json.reason, /hooked\.txt/);
  assert.equal(res.json.committed, true);
});

test("kind B: after an archive, a staged file halts the next call with JSON only", { skip: noGit }, () => {
  const project = finishedRun();
  assert.equal(nextIn(project).json.action, "archive");
  fs.writeFileSync(path.join(project.base, "extra.txt"), "x\n");
  git(project, ["add", "extra.txt"]);
  const before = snapshot(project.changeDir);
  const res = nextIn(project);
  assert.equal(res.json.action, "halt");
  assert.match(res.json.reason, /staged changes: extra\.txt/);
  assert.match(res.json.reason, /commit exists, is local/);
  assert.match(res.json.reason, /post-commit check 2\) is not repeated/);
  assert.equal(res.json.committed, true);
  assert.equal(res.json.archive, "skipped: pre-archive commit exists; run not archived");
  assert.deepEqual(snapshot(project.changeDir), before);
  assert.equal(folderStatus(project), "");
  assert.equal(commitCount(project), 2);
});

test("a .gitignore entry added after init halts at done before any commit", { skip: noGit }, () => {
  const project = finishedRun();
  for (const ignore of ["orchestrate/\n", "*.jsonl\n"]) {
    fs.writeFileSync(path.join(project.base, ".gitignore"), ignore);
    const res = nextIn(project);
    assert.equal(res.json.action, "halt", ignore);
    assert.match(res.json.reason, /git ignores .*run\.jsonl/, ignore);
    assert.equal(res.json.committed, false);
    assert.equal(commitCount(project), 1);
    git(project, ["diff", "--cached", "--quiet"]);
  }
});

test("a blank commit message halts as kind A and never stages the folder", { skip: noGit }, () => {
  const project = finishedRun({ policy: { archive: { commitMessage: "   " } } });
  const res = nextIn(project);
  assert.equal(res.json.action, "halt");
  assert.match(res.json.reason, /commitMessage/);
  assert.equal(res.json.committed, false);
  assert.equal(res.json.archive, "skipped: run halted");
  git(project, ["diff", "--cached", "--quiet"]);
  assert.equal(commitCount(project), 1);
});

test("the commit message comes from policy.archive.commitMessage", { skip: noGit }, () => {
  const project = finishedRun({ policy: { archive: { commitMessage: "docs({id}): ship it" } } });
  assert.equal(nextIn(project).json.action, "archive");
  assert.equal(git(project, ["log", "-1", "--format=%s"]), "docs(demo): ship it");
});

test("ignored files outside the probes are reported, not committed, and do not halt", { skip: noGit }, () => {
  const project = finishedRun();
  fs.writeFileSync(path.join(project.base, ".gitignore"), "reviews/\n.DS_Store\n");
  fs.mkdirSync(path.join(project.changeDir, "reviews"));
  fs.writeFileSync(path.join(project.changeDir, "reviews/notes.md"), "notes\n");
  fs.writeFileSync(path.join(project.changeDir, ".DS_Store"), "junk\n");
  const res = nextIn(project);
  assert.equal(res.json.action, "archive");
  assert.ok(res.json.ignored.includes("openspec/changes/demo/reviews/"), JSON.stringify(res.json.ignored));
  assert.ok(res.json.ignored.includes("openspec/changes/demo/.DS_Store"), JSON.stringify(res.json.ignored));
  const names = showNames(project);
  assert.ok(!names.some((n) => n.includes("notes.md")));
  assert.ok(names.includes(`${rel(project)}/tasks.md`));
  assert.equal(folderStatus(project), "");
});

test("nested root named with non-ASCII and a space: spaces in names stay unquoted", { skip: noGit }, () => {
  const project = finishedRun({ nest: "ząb dir" });
  fs.writeFileSync(path.join(project.base, ".gitignore"), "ig file.txt\n");
  fs.writeFileSync(path.join(project.changeDir, "ig file.txt"), "x\n");
  fs.writeFileSync(path.join(project.changeDir, "with space.md"), "x\n");
  const res = nextIn(project);
  assert.equal(res.json.action, "archive", res.stdout);
  assert.deepEqual(res.json.ignored, ["openspec/changes/demo/ig file.txt"]);
  const names = showNames(project);
  assert.ok(names.includes("ząb dir/openspec/changes/demo/with space.md"), names.join("|"));
  assert.ok(!names.some((n) => n.includes("ig file.txt")));
  assert.equal(folderStatus(project), "");

  const hooked = finishedRun({ nest: "ząb dir" });
  writeHook(hooked, "pre-commit", "echo x > 'hooked file.txt'\ngit add 'hooked file.txt'");
  const halt = nextIn(hooked);
  assert.equal(halt.json.action, "halt");
  assert.match(halt.json.reason, /hooked file\.txt/);
  assert.doesNotMatch(halt.json.reason, /"/);
});

// ---- the end of a run without the archive, and the read-only commands ---------------

test("without --archive the run ends done with no commit", { skip: noGit }, () => {
  const project = finishedRun({ archive: false });
  const res = nextIn(project);
  assert.equal(res.json.action, "done", res.stdout);
  assert.equal(res.json.archive, undefined);
  assert.equal(res.json.committed, undefined);
  assert.equal(commitCount(project), 1);
  assert.doesNotMatch(readReportFile(project), /Archive:/);
});

test("a date-prefixed id keeps its name as the archive folder", { skip: noGit }, () => {
  const project = finishedRun({ id: "2026-01-02-dated" });
  const res = nextIn(project);
  assert.equal(res.json.action, "archive", res.stdout);
  assert.equal(res.json.archivePath, "openspec/changes/archive/2026-01-02-dated");
  assert.equal(git(project, ["log", "-1", "--format=%s"]), MESSAGE("2026-01-02-dated"));
  // After the move the run is found in that folder.
  git(project, ["mv", rel(project), res.json.archivePath]);
  const verified = run(project, ["verify-archive", project.id, "--path", res.json.archivePath]);
  assert.equal(verified.json.archived, true, verified.stdout);
  const halted = nextIn(project);
  assert.equal(halted.json.reason, "Change 2026-01-02-dated is archived at openspec/changes/archive/2026-01-02-dated. Nothing was written.");
});

test("a run goes from init to the archive without context/, with the limit and the prices of openspec/orchestrate-policy.json", { skip: noGit }, () => {
  const route = (project, args) => run(project, args, { env: gitEnv(project) });
  const start = (policy) => {
    const project = makeOpenspecProject({ policy });
    gitInit(project);
    commitFiles(project, ["README.md"]);
    assert.equal(route(project, ["init", "demo", "--goal", "Add a thing", "--chain", "openspec", "--archive"]).json.step, "os-propose");
    writeArtifacts(project, { proposal: true, specs: 1, tasks: { done: 0, open: 1 } });
    preUpgradeDispatch(project);
    writeResult(project, { status: "done", note: "proposed", usage: { totalTokens: 1_000_000 } });
    return { project, second: route(project, ["next", "demo"]).json };
  };
  const capped = start({ limits: { maxTotalSteps: 1 } });
  assert.equal(capped.second.action, "halt");
  assert.equal(capped.second.reason, "Step budget 1 spent.");

  const usdPerMillionTokens = Object.fromEntries(POLICY.ladder.map(({ model }) => [model, 2]));
  const { project, second } = start({ prices: { usdPerMillionTokens } });
  assert.equal(second.step, "os-apply");
  writeArtifacts(project, { tasks: { done: 1, open: 0 } });
  writeResult(project, { status: "done", note: "applied" });
  assert.equal(route(project, ["next", "demo"]).json.step, "os-verify");
  writeVerify(project, PASS);
  writeResult(project, { status: "done", note: "verified" });
  assert.equal(route(project, ["next", "demo"]).json.action, "archive");
  assert.equal(route(project, ["status", "demo"]).json.cost.usd, 2);
  assert.match(readReportFile(project), /\$2\.00/);
  assert.equal(fs.existsSync(path.join(project.root, "context")), false);
});

test("init --chain openspec --archive halts when git ignores tasks.md", { skip: noGit }, () => {
  const project = makeOpenspecProject(TICKED);
  gitInit(project);
  fs.writeFileSync(path.join(project.root, ".gitignore"), "tasks.md\n");
  commitFiles(project, ["README.md"]);
  const res = run(project, ["init", "demo", "--goal", "x", "--chain", "openspec", "--archive"], { env: gitEnv(project) });
  assert.equal(res.status, 1, res.stdout);
  assert.match(res.json.reason, /git ignores openspec\/changes\/demo\/tasks\.md/);
  assert.equal(fs.existsSync(project.agentDir), false);
});

test("the archive action, a simulated move, verify-archive and next after the move", { skip: noGit }, () => {
  const project = finishedRun();
  writeOverride(project, { claudeCapture: { mode: "telemetry", require: false } });
  const capture = boundClaudeFixture({ project, chain: "openspec", n: null, step: "os-archive" });
  const env = { ...capture.env, [claudeEnv.session]: "" };
  const res = run(project, ["next", project.id], { env: { ...gitEnv(project), ...env } });
  assert.equal(res.json.action, "archive");
  const input = res.json.collectorInput;
  assert.deepEqual(input, { mode: "telemetry", router: { change: project.id, chain: "openspec", n: null, step: "os-archive" },
    checkpoint: { sessionId: capture.binding.sessionId, offset: 0 } });
  git(project, ["mv", rel(project), res.json.archivePath]);
  capture.write();
  const observed = ["--agent-id", "step-agent"];
  const measured = collectInput(project, input, env, observed);
  assert.equal(measured.usage.totalTokens, 151);
  assert.equal(measured.usageEvidence.status, "verified");
  capture.native.push({ ...capture.native[0], tool_use_id: "another-launch" });
  capture.write();
  const ambiguous = collectInput(project, input, env, observed);
  assert.equal(ambiguous.usageEvidence.reason, "ambiguous-history");
  assert.equal(ambiguous.usageEvidence.invocation, undefined);
  assert.equal(git(project, ["diff", "--name-only", "--", res.json.archivePath]), "");
  assert.equal(git(project, ["ls-files", "--others", "--", res.json.archivePath]), "");
  assert.equal(fs.existsSync(project.changeDir), false);
  const verified = run(project, ["verify-archive", "demo", "--chain", "openspec", "--path", res.json.archivePath]);
  assert.equal(verified.status, 0, verified.stdout);
  assert.deepEqual(verified.json, {
    archived: true,
    path: res.json.archivePath,
    report: `${res.json.archivePath}/orchestrate/report.md`,
  });
  const halted = nextIn(project);
  assert.equal(halted.status, 1, halted.stdout);
  assert.equal(halted.json.reason, `Change demo is archived at ${res.json.archivePath}. Nothing was written.`);
});

// ---- verify-archive -----------------------------------------------------------

const verify = (project, ...args) => run(project, ["verify-archive", project.id, "--chain", "openspec", ...args]);

// A project whose OpenSpec change was moved to each of `names` (the first gets the run folder, the rest are copies).
function archived(names, { live = false } = {}) {
  const project = makeOpenspecProject(TICKED);
  writeMetaFile(project, { id: "demo", goal: "x", chain: "openspec" });
  fs.writeFileSync(path.join(project.agentDir, "report.md"), "# Run report: demo\n");
  const first = moveToArchive(project, names[0].slice(0, 10));
  for (const name of names.slice(1)) fs.cpSync(first, path.join(project.root, "openspec/changes/archive", name), { recursive: true });
  if (live) fs.mkdirSync(project.changeDir, { recursive: true });
  return project;
}

test("verify-archive: archived true with the folder and the report", () => {
  const project = archived(["2026-02-03-demo"]);
  const res = verify(project);
  assert.equal(res.status, 0, res.stdout);
  assert.deepEqual(res.json, {
    archived: true,
    path: "openspec/changes/archive/2026-02-03-demo",
    report: "openspec/changes/archive/2026-02-03-demo/orchestrate/report.md",
  });
  // Without the flag the chain comes from the archived meta.json.
  assert.equal(run(project, ["verify-archive", "demo"]).json.archived, true);
});

test("verify-archive: false while the live folder exists, with or without an archive folder", () => {
  const live = makeOpenspecProject(TICKED);
  writeMetaFile(live, { id: "demo", goal: "x", chain: "openspec" });
  const res = verify(live);
  assert.equal(res.status, 1, res.stdout);
  assert.equal(res.json.archived, false);
  assert.match(res.json.reason, /^openspec\/changes\/demo still exists and no archive folder of demo/);
  const both = archived(["2026-02-03-demo"], { live: true });
  const res2 = verify(both);
  assert.equal(res2.json.archived, false);
  assert.equal(res2.json.reason, "openspec/changes/demo still exists next to openspec/changes/archive/2026-02-03-demo.");
});

test("verify-archive: no folder at all is false", () => {
  const project = makeOpenspecProject({ change: false });
  const res = verify(project);
  assert.equal(res.json.archived, false);
  assert.equal(res.json.reason, "No archive folder for demo under openspec/changes/archive/.");
});

test("verify-archive --path picks one folder, and a --path that misses lists the folders found", () => {
  const project = archived(["2026-02-03-demo", "2026-02-04-demo"]);
  const picked = verify(project, "--path", "./openspec/changes/archive/2026-02-04-demo/");
  assert.equal(picked.status, 0, picked.stdout);
  assert.equal(picked.json.path, "openspec/changes/archive/2026-02-04-demo");
  // A run that crossed midnight: the router named the next day, the CLI used the day before.
  const missed = verify(project, "--path", "openspec/changes/archive/2026-02-05-demo");
  assert.equal(missed.json.archived, false);
  assert.equal(missed.json.reason, "--path openspec/changes/archive/2026-02-05-demo is not an archive folder of demo. Archive folders of demo: openspec/changes/archive/2026-02-03-demo, openspec/changes/archive/2026-02-04-demo.");
  for (const bad of ["context/archive/2026-02-03-demo", "openspec/changes/archive/2026-02-03-demo/orchestrate", "openspec/changes/archive/2026-02-03-other"]) {
    const res = verify(project, "--path", bad);
    assert.equal(res.json.archived, false, bad);
    assert.match(res.json.reason, /is not an archive folder of demo/, bad);
  }
  const blank = verify(project, "--path");
  assert.equal(blank.json.reason, "--path needs a folder");
});

test("verify-archive: two folders without --path are ambiguous", () => {
  const project = archived(["2026-02-03-demo", "2026-02-04-demo"]);
  const res = verify(project);
  assert.equal(res.json.archived, false);
  assert.deepEqual(res.json.ambiguous, ["openspec/changes/archive/2026-02-03-demo", "openspec/changes/archive/2026-02-04-demo"]);
  assert.match(res.json.reason, /Pass --path\.$/);
});

// ---- status, risk and compare ---------------------------------------------------

test("status --chain openspec adds the OpenSpec state the router reads", () => {
  const project = makeOpenspecProject({ proposal: true, specs: 1, tasks: { done: 1, open: 2 } });
  const res = run(project, ["status", "demo", "--chain", "openspec"]);
  assert.equal(res.status, 0, res.stdout);
  assert.deepEqual(res.json.openspec, { planningComplete: true, tasks: { total: 3, complete: 1 } });
  const empty = makeOpenspecProject();
  assert.deepEqual(run(empty, ["status", "demo", "--chain", "openspec"]).json.openspec, { planningComplete: false, tasks: { total: 0, complete: 0 } });
});

test("risk --chain openspec reports no plan paths and no plan hits", () => {
  const project = makeOpenspecProject(TICKED);
  writeMetaFile(project, { id: "demo", goal: "x", chain: "openspec" });
  const res = run(project, ["risk", "demo", "--chain", "openspec"]);
  assert.equal(res.status, 0, res.stdout);
  assert.equal(res.json.planPaths, 0);
  assert.deepEqual(res.json.planHits, []);
  assert.deepEqual(res.json.unclassified, []);
});

// An OpenSpec run of `steps` verified entries with token figures, ended done, live or moved to the archive.
function compareSide({ tokens, model = "sonnet", effort = "high", move = null }) {
  const project = makeOpenspecProject(TICKED);
  writeLog(project, tokens.map((t, i) => entry(i + 1, i === 0 ? "os-apply" : "os-verify", { model, effort, usage: { totalTokens: t } })));
  writeMetaFile(project, { id: "demo", goal: "Add a thing", chain: "openspec", outcome: { action: "done", reason: "OpenSpec verify PASS" } });
  if (move) moveToArchive(project, move);
  return project;
}

test("compare --chain openspec reads a live and an archived side", () => {
  const baseline = compareSide({ tokens: [600, 400] });
  const routed = compareSide({ tokens: [300, 200], model: "haiku", effort: "medium", move: "2026-02-03" });
  const res = run(routed, ["compare", "demo", "--chain", "openspec", "--baseline", baseline.root]);
  assert.equal(res.status, 0, res.stdout);
  assert.equal(res.json.baseline.source, "changes");
  assert.equal(res.json.baseline.dir, path.join(baseline.changeDir, "orchestrate"));
  assert.equal(res.json.routed.source, "archive");
  assert.equal(res.json.routed.dir, path.join(routed.root, "openspec/changes/archive/2026-02-03-demo/orchestrate"));
  assert.equal(res.json.comparable, true, JSON.stringify(res.json.reasons));
  assert.equal(res.json.dropPercent, 50);
  assert.equal(res.json.baseline.plan, null);
  // A live folder wins over an archived one, with the same warning as the 10x chain.
  const both = compareSide({ tokens: [100] });
  const archivedDir = path.join(both.root, "openspec/changes/archive/2026-02-03-demo/orchestrate");
  fs.mkdirSync(archivedDir, { recursive: true });
  fs.writeFileSync(path.join(archivedDir, "run.jsonl"), JSON.stringify(entry(1, "os-apply", { usage: { totalTokens: 9999 } })) + "\n");
  const res2 = run(both, ["compare", "demo", "--chain", "openspec", "--baseline", baseline.root]);
  assert.equal(res2.json.routed.source, "changes");
  assert.equal(res2.json.routed.tokens.total, 100);
  assert.ok(res2.json.warnings.includes("archive-also-present:routed"), JSON.stringify(res2.json.warnings));
});

test("compare --chain openspec does not read a 10x side", () => {
  const baseline = compareSide({ tokens: [600] });
  const routed = compareSide({ tokens: [300] });
  // A 10x run log of the same id in the routed project is not the OpenSpec side.
  removeTree(routed.agentDir);
  const tenx = path.join(routed.root, "context/changes/demo/orchestrate");
  fs.mkdirSync(tenx, { recursive: true });
  fs.writeFileSync(path.join(tenx, "run.jsonl"), JSON.stringify(entry(1, "plan")) + "\n");
  const res = run(routed, ["compare", "demo", "--chain", "openspec", "--baseline", baseline.root]);
  assert.equal(res.status, 1, res.stdout);
  assert.match(res.json.reason, /^routed: no run\.jsonl found for demo\. Looked in: .*openspec\/changes\/demo\/orchestrate\/run\.jsonl/);
});

function initSnapshot(root) {
  const rows = [];
  function walk(dir) {
    for (const name of fs.readdirSync(dir).sort()) {
      const abs = path.join(dir, name);
      const st = fs.lstatSync(abs);
      rows.push([path.relative(root, abs), st.mode, st.mtimeMs, st.isFile() ? fs.readFileSync(abs) : null]);
      if (st.isDirectory()) walk(abs);
    }
  }
  walk(root);
  return rows;
}

for (const id of ["demo", "2026-01-02-dated"]) {
  for (const prior of [false, true]) {
    for (const archiveFlag of [false, true]) {
      test(`duplicate archived init preserves all state (openspec, ${id}, prior ${prior}, archive ${archiveFlag})`, () => {
        const project = makeOpenspecProject({ id });
        gitInit(project);
        commitFiles(project, ["README.md"]);
        const args = ["init", id, "--chain", "openspec", "--goal", "again"];
        if (prior) assert.equal(run(project, args, { env: gitEnv(project) }).json.action, "run");
        fs.mkdirSync(project.agentDir, { recursive: true });
        fs.writeFileSync(path.join(project.agentDir, "meta.json.123.tmp"), "retain temp bytes");
        const names = id.startsWith("2026-") ? [id] : ["2026-01-02-demo", "2026-02-03-demo"];
        for (const name of names) fs.mkdirSync(path.join(project.root, "openspec/changes/archive", name), { recursive: true });
        const before = initSnapshot(project.root);
        const res = run(project, [...args, ...(archiveFlag ? ["--archive"] : [])], { env: gitEnv(project) });
        assert.equal(res.status, 1, res.stdout);
        assert.equal(res.json.action, "halt");
        for (const named of [`openspec/changes/${id}`, ...names.map((name) => `openspec/changes/archive/${name}`)]) {
          assert.ok(res.json.reason.includes(named), res.json.reason);
        }
        assert.deepEqual(initSnapshot(project.root), before);
      });
    }
  }
}

test("OpenSpec init ignores suffix collisions and archives owned only by 10x", () => {
  const project = makeOpenspecProject();
  fs.mkdirSync(path.join(project.root, "openspec/changes/archive/2026-01-02-x-demo"), { recursive: true });
  fs.mkdirSync(path.join(project.root, "context/archive/2026-01-02-demo"), { recursive: true });
  const args = ["init", "demo", "--chain", "openspec", "--goal", "fresh"];
  assert.equal(run(project, args).json.action, "run");
  assert.match(run(project, args).json.reason, /Step 1 .* has no result/);
});
