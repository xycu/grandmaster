import * as openspec from "../../skills/grandmaster/test/fixture.mjs";

export const chains = [openspec];

export function chainFixture(id) {
  const found = chains.find(chain => chain.id === id);
  if (!found) throw new Error(`Missing test fixture for ${id}`);
  return found;
}
