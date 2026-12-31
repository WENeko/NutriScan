import { describe, expect, it } from "vitest";
import { COMPOUNDS, elementalMg } from "./compounds";

describe("élément actif d'un composé", () => {
  it("500 mg de citrate de magnésium apportent environ 80 mg de magnésium", () => {
    const citrate = COMPOUNDS.find(c => c.id === "mg-citrate")!;
    expect(citrate.nutrient).toBe("magnesium_mg");
    expect(elementalMg(500, citrate.percent)).toBe(81);
  });
  it("suit la teneur de l'étiquette et ne dépasse jamais le poids du composé", () => {
    expect(elementalMg(500, 16)).toBe(80);
    expect(elementalMg(500, 160)).toBe(500);
  });
});
