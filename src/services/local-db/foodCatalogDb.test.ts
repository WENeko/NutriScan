import { describe, expect, it } from "vitest";
import { buildCatalogSearch } from "./foodCatalogDb";

describe("buildCatalogSearch", () => {
  it("ignore les accents et exige chaque mot partiel", () => {
    const s = buildCatalogSearch("Pâtes  complèt", 8)!;
    expect(s.params).toEqual(["%pates%", "%complet%", "%Pâtes  complèt%", "FR", 8]);
    expect(s.sql).toContain("(aliases LIKE ? AND aliases LIKE ?) OR name LIKE ?");
  });
  it("renvoie null pour une recherche vide", () => {
    expect(buildCatalogSearch("  %", 8)).toBeNull();
  });
});
