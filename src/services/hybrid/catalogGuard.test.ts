import { describe, expect, it } from "vitest";
import { guardCatalogHits, isRawStarchName } from "./catalogGuard";

const rec = (name: string, calories: number) => ({ id: name, source: "ciqual", name, per100: { calories, proteins: 10, carbs: 50, fats: 2 } });

describe("garde-fou cru/cuit", () => {
  it("reconnaît féculents et légumineuses crus, pas les légumes verts", () => {
    expect(isRawStarchName("Lentille verte, sèche")).toBe(true);
    expect(isRawStarchName("Lentille corail, sèche")).toBe(true);
    expect(isRawStarchName("Riz blanc, cru")).toBe(true);
    expect(isRawStarchName("Pois chiche, cuit")).toBe(false);
    expect(isRawStarchName("Haricot vert, cru")).toBe(false);
  });
  it("sur photo, écarte la fiche crue quand une fiche cuite existe", () => {
    const out = guardCatalogHits([rec("Riz blanc, cru", 350), rec("Riz blanc, cuit", 130)], true);
    expect(out.map((r) => r.name)).toEqual(["Riz blanc, cuit"]);
  });
  it("sur photo, convertit par ÷2,5 quand seule la fiche crue existe", () => {
    const [out] = guardCatalogHits([rec("Quinoa, cru", 350)], true);
    expect(out.name).toBe("Quinoa, cru (cuit)");
    expect(out.per100.calories).toBe(140);
  });
  it("en saisie texte, ne modifie rien", () => {
    const hits = [rec("Quinoa, cru", 350)];
    expect(guardCatalogHits(hits, false)).toBe(hits);
  });
});
