import { describe, expect, it } from "vitest";
import { matchesSearch } from "./tolerant-search";

describe("tolerant search", () => {
  it("ignores accents and case", () => expect(matchesSearch("Purée de légumes", "PUREE LEG")).toBe(true));
  it("ignores extra and missing spaces", () => {
    expect(matchesSearch("Petit déjeuner", "  petit   dej ")).toBe(true);
    expect(matchesSearch("Petit déjeuner", "petitdej")).toBe(true);
    expect(matchesSearch("Petitdéjeuner", "petit dej")).toBe(true);
  });
  it("matches partial words in any order and across fields", () => expect(matchesSearch("Poulet rôti décembre", "dec poul")).toBe(true));
  it("requires all terms", () => expect(matchesSearch("Poulet rôti", "poul riz")).toBe(false));
  it("handles ligatures and empty queries", () => {
    expect(matchesSearch("Œufs", "oeuf")).toBe(true);
    expect(matchesSearch("Repas", " ")).toBe(true);
  });
});