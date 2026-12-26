// Assemble an installable marketplace from tracked working-tree files.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { check } from "./version-check.mjs";

const source = path.resolve(import.meta.dirname, "..");
const name = "grandmaster";
const claude = ".claude-plugin/plugin.json";
const codex = ".codex-plugin/plugin.json";
const catalog = ".claude-plugin/marketplace.json";
// Reject stale namespaces in executable files, including prompts and rules.
const oldAgent = /\borchestrate:(step|score)\b/;

function read(file) {
  const fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
  try {
    if (!fs.fstatSync(fd).isFile()) throw new Error("Expected a regular file: " + file);
    return fs.readFileSync(fd);
  } finally {
    fs.closeSync(fd);
  }
}

function json(root, file) {
  return JSON.parse(read(path.join(root, file)));
}

function write(root, file, value) {
  const target = path.join(root, file);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, typeof value === "object" && !Buffer.isBuffer(value)
    ? JSON.stringify(value, null, 2) + "\n" : value, { flag: "wx" });
}

function readme(description) {
  return `# Grandmaster

${description}

[Setup and upgrade instructions](https://github.com/xycu/grandmaster). This branch is generated.

Claude Code

    /plugin marketplace add xycu/grandmaster
    /plugin install grandmaster@grandmaster

Codex

    codex plugin marketplace add xycu/grandmaster
    codex plugin add grandmaster@grandmaster

Use Node.js 24+, Git and OpenSpec 2.0.0. Commit the project config and generated skills with propose, apply and verify enabled.
Start a fresh session. In Claude Code run \`/grandmaster <change-name>\` or \`/grandmaster:grandmaster\` on a name collision.
In Codex, explicitly select \`grandmaster\` from the skill picker. The default isolated run pushes a branch and opens a PR for review.

[Moving from OpenSpec 2.0.x](https://github.com/xycu/grandmaster#moving-from-openspec-20x)
Finish active work with the original plugin. Validate Grandmaster before retiring only the old OpenSpec installation.
Keep the original catalog for 10x and save the old plugin and policy for rollback.
`;
}

export function buildPlugins(folder, { withTests = false } = {}) {
  const root = path.resolve(folder);
  fs.mkdirSync(root, { recursive: true });
  if (!fs.lstatSync(root).isDirectory() || fs.readdirSync(root).length) throw new Error("Expected an empty directory: " + root);

  const files = execFileSync("git", ["ls-files", "-z", "--", "shared", "skills", "agents", "hooks",
    "docs/REFERENCE.md", "LICENSE", claude, codex], { cwd: source, env: { PATH: process.env.PATH }, encoding: "utf8" })
    .split("\0").filter(Boolean);
  for (const file of [claude, codex, "docs/REFERENCE.md", "LICENSE"]) {
    if (!files.includes(file)) throw new Error("Missing tracked file: " + file);
  }
  const errors = check(source);
  if (errors.length) throw new Error(errors.join("\n"));
  const { description } = json(source, claude);
  const dest = path.join(root, "plugins", name);
  for (const file of files) {
    if (file.includes("/test/") && !withTests) continue;
    write(dest, file, read(path.join(source, file)));
  }
  const market = json(source, catalog);
  market.plugins[0].source = "./plugins/" + name;
  write(root, catalog, market);
  for (const dir of [root, dest]) write(dir, "README.md", readme(description));
  checkBuild(root);
}

export function checkBuild(folder) {
  const root = path.resolve(folder);
  if (!fs.lstatSync(root).isDirectory()) throw new Error("Expected a directory: " + root);
  for (const entry of fs.readdirSync(root, { recursive: true, withFileTypes: true })) {
    if (entry.isDirectory()) continue;
    const file = path.join(entry.parentPath, entry.name);
    if (!entry.isFile()) throw new Error("Expected a regular file: " + file);
    if (!path.relative(root, file).split(path.sep).some(dir => ["test", "docs"].includes(dir)) && oldAgent.test(read(file).toString())) {
      throw new Error("Unreplaced plugin name in " + file);
    }
  }

  const { version, description } = json(source, claude);
  const market = json(root, catalog);
  if (market.name !== name || market.metadata.version !== version || market.plugins.length !== 1 || "renames" in market) {
    throw new Error("Invalid marketplace or version");
  }
  if (fs.readdirSync(path.join(root, "plugins")).join() !== name) throw new Error("Unexpected plugin");
  const entry = market.plugins.find(item => item.name === name);
  if (entry?.source !== "./plugins/" + name || entry.description !== description || "version" in entry) {
    throw new Error("Invalid marketplace entry for " + name);
  }
  const dest = path.join(root, entry.source);
  const requirePath = (file) => {
    const absolute = path.resolve(dest, file);
    if (!absolute.startsWith(dest + path.sep) || !fs.existsSync(absolute)) throw new Error("Invalid plugin path: " + file);
  };
  for (const file of [claude, codex]) {
    const manifest = json(dest, file);
    if (manifest.name !== name || manifest.version !== version || manifest.description !== description) {
      throw new Error("Invalid name, version or description in " + name + "/" + file);
    }
    if (file === codex && JSON.stringify(manifest.hooks) !== "{}") throw new Error("Unexpected Codex hooks");
    for (const value of Object.values(manifest).flat()) {
      if (typeof value === "string" && value.startsWith("./")) requirePath(value);
    }
    requirePath(path.join(manifest.skills, name, "SKILL.md"));
  }
  if (fs.readdirSync(path.join(dest, "skills")).join() !== name) throw new Error("Unexpected skill in " + name);
  if (fs.readdirSync(path.join(dest, "agents")).join() !== "step.md") throw new Error("Unexpected agent in " + name);
  for (const file of ["agents/step.md", "shared/scripts/route.mjs", "shared/policy.json", "shared/codex-policy.json",
    "shared/rules/top.md", "skills/grandmaster/policy.json", "skills/grandmaster/scripts/chain.mjs"]) requirePath(file);
  for (const group of Object.values(json(dest, "hooks/hooks.json").hooks).flat()) {
    for (const { command } of group.hooks) {
      const match = /^node "\$\{CLAUDE_PLUGIN_ROOT\}\/([^"]+)"$/.exec(command);
      if (!match) throw new Error("Unexpected hook command: " + command);
      requirePath(match[1]);
    }
  }
  return version;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [, , folder, flag] = process.argv;
  if (!folder || folder.startsWith("-") || (flag !== undefined && flag !== "--with-tests") || process.argv.length > 4) {
    console.error("Usage: node tools/build-plugins.mjs <folder> [--with-tests]");
    process.exitCode = 2;
  } else {
    try {
      buildPlugins(folder, { withTests: Boolean(flag) });
    } catch (error) {
      console.error("build-plugins: " + error.message);
      process.exitCode = 1;
    }
  }
}
