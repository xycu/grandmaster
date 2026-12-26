import { installedChains } from "./chains.mjs";
import { isFailure, isObject, providerOf, trailingFailures } from "./state.mjs";

// Lowest ladder index whose effort is at least `name` in policy.rigor.effortOrder.
// An unknown name is ignored (index 0); no entry that high gives the top index.
function effortFloorTier(policy, name) {
  const order = Array.isArray(policy.rigor?.effortOrder) ? policy.rigor.effortOrder : [];
  const want = order.indexOf(name);
  if (want < 0) return 0;
  const idx = policy.ladder.findIndex((entry) => order.indexOf(entry.effort) >= want);
  return idx < 0 ? policy.ladder.length - 1 : idx;
}

export function tierFor(d, log, policy, plan, meta, level) {
  const s = policy.steps[d.step];
  let tier = s.baseTier;
  const parts = [`base ${s.baseTier}`];
  if (d.bump) { tier += d.bump; parts.push(`${d.bump > 0 ? "+" : ""}${d.bump} from ${d.bumpWhy ?? "results"}`); }
  const fails = trailingFailures(log, d.step);
  // The failure bump goes in inside settle (below), so an interactive step can count it in rungs that clear its floor.
  const failBump = fails * policy.escalation.perFailure;
  if (fails) parts.push(`+${failBump} for ${fails} failed attempt(s)`);
  const offset = policy.rigor?.tierOffset?.[level]?.[d.step];
  const minEffort = policy.rigor?.minEffort?.[level];
  const interactive = Boolean(s.interactive || d.interactive) && typeof minEffort === "string";
  const order = Array.isArray(policy.rigor?.effortOrder) ? policy.rigor.effortOrder : [];
  const want = interactive ? order.indexOf(minEffort) : -1;
  const top = policy.ladder.length - 1;
  const floorIdx = interactive ? effortFloorTier(policy, minEffort) : 0;
  // A rung at or above the index floor whose own effort is below the floor: the effort floor never lets a step stay there.
  const belowFloor = (i) => want >= 0 && i >= floorIdx && i <= top && order.indexOf(policy.ladder[i].effort) < want;
  // The failure bump of an interactive step counts only rungs that clear its effort floor, so each failed attempt reaches
  // a rung the step can run on. A start on such a rung first moves past it at no cost. On a ladder ordered by effort no
  // rung is skipped, so this is plain addition. Returns the tier and the rung it skipped, if any.
  const addFailures = (t) => {
    if (!failBump || want < 0) return { t: t + failBump, skipped: null };
    let pos = t;
    let skipped = null;
    while (pos < top && belowFloor(pos)) { skipped = skipped ?? pos; pos++; }
    for (let k = 0; k < failBump && pos < top; k++) {
      pos++;
      while (pos < top && belowFloor(pos)) { skipped = skipped ?? pos; pos++; }
    }
    return { t: pos, skipped };
  };
  // Rigor offset, failure bump, clamp, then the effort floor. Returns the final tier and what it did.
  const settle = (start) => {
    const notes = [];
    let t = start;
    if (Number.isInteger(offset) && offset !== 0) { t += offset; notes.push(`${offset > 0 ? "+" : ""}${offset} rigor ${level}`); }
    const bumped = addFailures(t);
    t = bumped.t;
    const clamped = Math.max(s.minTier ?? 0, Math.min(s.maxTier ?? policy.ladder.length - 1, t, policy.ladder.length - 1));
    if (clamped !== t) notes.push(`clamped to ${clamped}`);
    let final = clamped;
    if (interactive) {
      // Applied last, so the floor wins over maxTier and over every discount.
      if (final < floorIdx) final = floorIdx;
      notes.push(`floor ${minEffort} (tier ${floorIdx})`);
      // The ladder need not be ordered by effort, so the index floor alone can leave the step on a rung whose own
      // effort is below the floor. Move up past such rungs; an effort name missing from effortOrder counts as below.
      if (want >= 0) {
        const landed = final;
        while (final < top && order.indexOf(policy.ladder[final].effort) < want) final++;
        if (final !== landed) notes.push(`skips ${policy.ladder[landed].effort} rung (tier ${final})`);
        else if (bumped.skipped !== null && final === t) notes.push(`skips ${policy.ladder[bumped.skipped].effort} rung (tier ${final})`);
      }
    }
    return { final, notes };
  };
  // The cheaper first attempt of an isolated run (a failed one is rolled back): the retry pays the failure bump on the base.
  const drop = firstAttemptDrop(d, log, policy, meta, fails, tier);
  tier -= drop;
  const settled = settle(tier);
  const cheap = drop > 0 && settled.final < settle(tier + drop).final;
  if (drop > 0) parts.push("-" + drop + (cheap ? " first attempt" : " first attempt not applied (clamp or floor)"));
  parts.push(...settled.notes);
  return { tier: settled.final, fails, simple: false, cheap, tierWhy: parts.join(", ") };
}

// The tier drop of a first attempt (escalation.firstAttempt), or 0. Only in an isolated run, for a listed template, when
// the step has no earlier failed entry and no trailing failure, and no negative bump applies. `fromRungs` lists the ladder rungs a drop may start from; null means
// any. A `drop` that is not a positive integer, or a block of another shape, turns it off.
function firstAttemptDrop(d, log, policy, meta, fails, tier) {
  const cfg = policy.escalation?.firstAttempt;
  if (meta.isolated !== true || !isObject(cfg) || !Number.isInteger(cfg.drop) || cfg.drop <= 0) return 0;
  if (!Array.isArray(cfg.templates) || !cfg.templates.includes(d.template ?? d.step)) return 0;
  if (fails !== 0 || d.bump < 0 || log.some((e) => e.step === d.step && isFailure(e))) return 0;
  if (cfg.fromRungs != null) {
    const rung = policy.ladder[tier];
    const listed = Array.isArray(cfg.fromRungs) && rung && cfg.fromRungs.some((r) =>
      providerOf(r) === providerOf(rung) && r?.model === rung.model && r?.effort === rung.effort);
    if (!listed) return 0;
  }
  return cfg.drop;
}

// Every {name} the router fills in a prompt: the `vars` of route.mjs plus `workdir` of the worktree rules. promptProblem
// halts on any other name; render() uses the same pattern.
export const PROMPT_PLACEHOLDERS = ["id", "goal", "findings", "workdir"];

// The merged policy may name a template from any installed skill.
export function narrowPlaceholders() {
  const narrow = { worktree: ["workdir"], suffix: [] };
  for (const mod of installedChains()) Object.assign(narrow, mod.placeholders);
  return narrow;
}

export function render(tpl, vars) {
  return tpl.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? "");
}
