// Keep both identities even when a skill is absent. Ownership, archival lookup
// and publication locks must see runs created by the other installation.
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

export const SHARED_DIR = path.resolve(import.meta.dirname, "..");
// The run folder inside a change folder. Version 1 called it agent-smith. Archives keep that name.
export const STATE_DIR = "orchestrate";
export const OLD_STATE_DIR = "agent-smith";
// The project policy of version 1, for both chains. A project that still has it gets this halt from every reader.
export const OLD_POLICY_FILE = "context/foundation/agent-smith-policy.json";
export const OLD_POLICY_HALT = `Found ${OLD_POLICY_FILE}, which this version does not read. ` +
  "Finish open agent-smith runs with the last 1.x release first. " +
  "Then move the keys to context/foundation/orchestrate-policy.json (10x) or openspec/orchestrate-policy.json (OpenSpec), " +
  "remove the old file and commit the change. Nothing was written.";
export const oldRunHalt = (id, place) => `Change ${id} has an agent-smith run at ${place}. This version cannot continue it. ` +
  "Finish it with the last 1.x release. If the run has ended, archive the change. Nothing was written.";

// Only readers of finished runs accept the old folder. The new one wins when both exist.
export function runStateDir(changeDir) {
  const dirs = [STATE_DIR, OLD_STATE_DIR].map(name => path.join(changeDir, name));
  return dirs.find(dir => fs.existsSync(dir)) ?? dirs[0];
}

export const DATED_ID = /^\d{4}-\d{2}-\d{2}-/;
const dated = (name, id) => DATED_ID.test(name) && name.slice(11) === id;
export const CHAINS = [
  { id: "10x", liveRoot: "context/changes", archiveRoot: "context/archive",
    isArchiveName: dated },
  { id: "openspec", skill: "grandmaster", liveRoot: "openspec/changes", archiveRoot: "openspec/changes/archive",
    policyFile: "openspec/orchestrate-policy.json",
    isArchiveName: (name, id) => dated(name, id) || (DATED_ID.test(id) && name === id) },
];
// Legacy records omitted the 10x identity. It is still first in the publication lock order.
export const LEGACY_CHAIN = "10x";
export const DEFAULT_CHAIN = "openspec";
export const CHAIN_IDS = CHAINS.map(({ id }) => id);
export const SKILL_DIR = path.resolve(SHARED_DIR, "../skills", chainInfo().skill);

export function chainInfo(id = DEFAULT_CHAIN) {
  const info = CHAINS.find(chain => chain.id === id);
  if (!info) throw new Error(`Unknown chain ${id}.`);
  return info;
}

export function installedLayers() {
  return [SHARED_DIR, SKILL_DIR];
}

export function pluginPolicyFiles() {
  return installedLayers().map(dir => path.join(dir, "policy.json"));
}

// Only entry points await imports. Downstream readers stay synchronous.
let loaded;
export async function loadChains(selected = DEFAULT_CHAIN) {
  if (selected !== DEFAULT_CHAIN) throw new Error("Only OpenSpec is supported.");
  const file = path.join(SKILL_DIR, "scripts/chain.mjs");
  loaded ??= await import(pathToFileURL(file));
  return loaded;
}

export function chainModule(id = DEFAULT_CHAIN) {
  if (!loaded || id !== DEFAULT_CHAIN) throw new Error(`Chain ${id} is not installed. Nothing was written.`);
  return loaded;
}

export function installedChains() {
  return loaded ? [loaded] : [];
}
