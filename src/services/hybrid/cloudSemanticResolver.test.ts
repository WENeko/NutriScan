import { afterEach, describe, expect, it, vi } from "vitest";
import { resolveCloudFoodItems, localNameMatches } from "./cloudSemanticResolver";
import { resolveFoodItem } from "./nutritionResolver";
import { validatedSelections } from "../../../supabase/functions/_shared/foodSelection";

const { invoke, catalog } = vi.hoisted(() => ({ invoke: vi.fn(), catalog: vi.fn(async () => []) }));
vi.mock("./catalogGuard", () => ({ searchGuardedCatalog: catalog }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { functions: { invoke } } }));
afterEach(() => vi.clearAllMocks());

describe("cloud-only semantic nutrition", () => {
  it("résout une fiche locale sans réseau en préservant les portions et micros inconnus", async () => {
    catalog.mockResolvedValueOnce([{ id: "ciqual:1", name: "Oignon cuit", per100: { calories: 40, proteins: 1, carbs: 8, fats: 0 } }] as any);
    const [item] = await resolveCloudFoodItems([{ name: "Oignons cuits", weightG: 50, unitCount: 1, unitWeightG: 50, unitLabel: "oignon" }], { allowNetwork: false });
    expect(item).toMatchObject({ name: "Oignons cuits", estimated_weight_g: 50, unit_count: 1, calories: 20, source: "reference" });
    expect(item.iron_mg).toBeUndefined();
    expect(invoke).not.toHaveBeenCalled();
  });
  it("ne remplace pas un plat composé par un seul ingrédient local", async () => {
    catalog.mockResolvedValueOnce([{ id: "ciqual:2", name: "Pomme de terre cuite", per100: { calories: 80, proteins: 2, carbs: 18, fats: 0 } }] as any);
    const [item] = await resolveCloudFoodItems([{ name: "Poêlée de pommes de terre aux lardons", weightG: 280 }], { allowNetwork: false });
    expect(item.source).toBe("unresolved");
    expect(invoke).not.toHaveBeenCalled();
  });
  it("conserve la cuisson et rejette les correspondances partielles", () => {
    expect(localNameMatches("Lentilles cuites", "Lentilles sèches")).toBe(false);
    expect(localNameMatches("Poulet rôti", "Poulet cru")).toBe(false);
    expect(localNameMatches("Huile végétale", "Huile de coco")).toBe(false);
    expect(localNameMatches("Pomme", "Pomme de terre")).toBe(false);
    expect(localNameMatches("Pommes de terre", "Pomme")).toBe(false);
    expect(localNameMatches("Riz cuit", "Riz cuit avec légumes")).toBe(false);
    expect(localNameMatches("Pommes de terre sautées", "Pomme de terre sautée")).toBe(true);
  });
  it("keeps every detected portion field and name, using only selected record values", async () => {
    invoke.mockResolvedValue({ data: { results: [{ index: 0, id: "usda:123", name: "Fish, cooked", source: "usda", per100: { calories: 125, proteins: 24, carbs: 0, fats: 3 } }] }, error: null });
    const [out] = await resolveCloudFoodItems([{ name: "Filet de poisson cuit", weightG: 130.5, unitCount: 1, unitWeightG: 130.5, unitLabel: "filet" }]);
    expect(out).toMatchObject({ name: "Filet de poisson cuit", estimated_weight_g: 130.5, unit_count: 1, unit_weight_g: 130.5, unit_label: "filet", calories: 163, proteins: 31.3, nutrition_reference: { id: "usda:123", name: "Fish, cooked" } });
  });
  it("never replaces Schupfnudeln by apple or potato on an unapproved match", async () => {
    invoke.mockResolvedValue({ data: { results: [{ index: 0, per100: null, source: "unresolved" }] }, error: null });
    const [out] = await resolveCloudFoodItems([{ name: "Schupfnudeln cuits (nouilles de pommes de terre)", weightG: 180 }], { customFoods: [{ name: "Pomme", calories_per_100g: 52 }] });
    expect(out.name).toBe("Schupfnudeln cuits (nouilles de pommes de terre)");
    expect(out.source).toBe("unresolved");
    expect(out.calories).toBe(0);
    expect(invoke).toHaveBeenCalledTimes(1);
  });
  it("rejects incomplete macro records rather than presenting missing fat as zero", async () => {
    invoke.mockResolvedValue({ data: { results: [{ index: 0, source: "usda", per100: { calories: 120, proteins: 24 } }] }, error: null });
    const [out] = await resolveCloudFoodItems([{ name: "Poisson", weightG: 130 }]);
    expect(out.source).toBe("unresolved");
  });
  it("retains the existing resolver behavior outside cloud hybrid", async () => {
    const out = await resolveFoodItem({ name: "POULET RÔTI", weightG: 200 }, { customFoods: [{ name: "Poulet rôti", calories_per_100g: 165 }], allowNetwork: false });
    expect(out.name).toBe("Poulet rôti");
    expect(out.calories).toBe(330);
    expect(invoke).not.toHaveBeenCalled();
  });
  it("accepts IDs only from supplied candidates, never AI nutrition values", () => {
    const requests = [{ index: 0, name: "poisson", candidates: [{ id: "fish", name: "Poisson cuit" }] }];
    expect(validatedSelections({ matches: [{ index: 0, id: "invented", equivalent: true, calories: 9999 }] }, requests).size).toBe(0);
    expect(validatedSelections({ matches: [{ index: 0, id: "fish", equivalent: false }] }, requests).size).toBe(0);
    expect(validatedSelections({ matches: [{ index: 0, id: "fish", equivalent: true }] }, requests).get(0)).toBe("fish");
    expect(validatedSelections({ matches: [{ index: 0, id: "fish", equivalent: true }, { index: 0, id: "fish", equivalent: true }] }, requests).size).toBe(0);
  });
});