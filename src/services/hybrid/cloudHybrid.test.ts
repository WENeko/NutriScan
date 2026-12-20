import { describe, expect, it, vi } from "vitest";
import { analyzeMealCloudHybrid, cloudItemToQuery, resolveCloudChoice } from "./cloudHybridService";
const { invoke } = vi.hoisted(() => ({ invoke: vi.fn(async (name: string, _options: any) => name === "resolve-cloud-foods"
  ? { data: { results: [{ index: 0, id: "library:0", name: "Poulet rôti", source: "library", per100: { calories: 165, proteins: 31, carbs: 0, fats: 3.6, iron_mg: 1, creatine_mg: 400 } }] }, error: null }
  : { data: { items: [] }, error: null }) }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { functions: { invoke } } }));
vi.mock("./catalogGuard", () => ({ searchGuardedCatalog: vi.fn(async () => []), suggestLocalChoices: vi.fn(async () => []), findLocalChoiceRecord: vi.fn(async () => null) }));
import { buildCloudDetectionSystemContent, buildSystemContent } from "../../../supabase/functions/_shared/mealAnalysisPrompt";

/**
 * Règles métier du mode hybride cloud :
 *  1. Les nutriments du modèle cloud sont IGNORÉS — seuls noms/masses/unités
 *     alimentent le résolveur déterministe.
 *  2. Les cinq champs de portion (name, estimated_weight_g, unit_count,
 *     unit_weight_g, unit_label) sont conservés jusqu'au résolveur.
 *  3. Les listes de micronutriments (standard + personnalisés) restent
 *     dynamiques : un nutriment custom de la bibliothèque est résolu.
 */

const LIBRARY = [
  {
    name: "Poulet rôti",
    calories_per_100g: 165,
    proteins_per_100g: 31,
    carbs_per_100g: 0,
    fats_per_100g: 3.6,
    nutrients_std: { iron_mg: 1 },
    nutrients_custom: { creatine_mg: 400 },
  },
];

const CUSTOM_NUTRIENTS = [{ key: "creatine_mg", label: "Créatine", unit: "mg", category: "custom" as const }];

function cloudDetection() {
  return {
    meal_name: "Poulet rôti",
    confidence_score: 92,
    items: [
      {
        food_name: "poulet rôti",
        estimated_weight_g: 200,
        unit_count: 2,
        unit_weight_g: 100,
        unit_label: "escalope",
        // Valeurs hallucinées du modèle : ne doivent JAMAIS ressortir.
        calories: 9999,
        proteins: 999,
      },
    ],
  };
}

describe("cloudItemToQuery", () => {
  it("conserve les cinq champs de portion", () => {
    const q = cloudItemToQuery(cloudDetection().items[0], 0.92);
    expect(q).toMatchObject({
      name: "poulet rôti",
      weightG: 200,
      unitCount: 2,
      unitWeightG: 100,
      unitLabel: "escalope",
    });
  });

  it("rejette un item sans nom", () => {
    expect(cloudItemToQuery({ estimated_weight_g: 50 })).toBeNull();
  });
  it("rejette les masses invalides au lieu de fabriquer une portion", () => {
    expect(cloudItemToQuery({ name: "Poulet", estimated_weight_g: -20 })).toBeNull();
    expect(cloudItemToQuery({ name: "Poulet" })).toBeNull();
  });
});

describe("analyzeMealCloudHybrid", () => {
  it("ignore les nutriments du cloud et résout via la bibliothèque", async () => {
    const res = await analyzeMealCloudHybrid(
      { text: "poulet rôti", custom_foods: LIBRARY, custom_nutrients: CUSTOM_NUTRIENTS },
      async () => cloudDetection(),
      "Test Cloud",
    );
    const item = res.items[0];
    // 165 kcal/100 g × 200 g = 330 — pas 9999.
    expect(item.calories).toBe(330);
    expect(item.proteins).toBe(62);
    expect(item.source).toBe("library");
    expect(item.name).toBe("poulet rôti");
    expect(item.food_name).toBe("poulet rôti");
    // Portions conservées.
    expect(item.estimated_weight_g).toBe(200);
    expect(item.unit_count).toBe(2);
    expect(item.unit_weight_g).toBe(100);
    expect(item.unit_label).toBe("escalope");
    // Micro standard de la bibliothèque (1 mg/100 g × 200 g).
    expect(item.iron_mg).toBe(2);
    // Micro personnalisé dynamique (400 mg/100 g × 200 g).
    expect(item.creatine_mg).toBe(800);
    // Totaux recalculés depuis les items résolus.
    expect(res.total_summary.calories).toBe(330);
    expect(res.pipeline.detector).toBe("Test Cloud");
    expect(item.vitamin_d_ug).toBeUndefined();
    expect(invoke).not.toHaveBeenCalled();
  });

  it("échoue si le cloud ne détecte rien", async () => {
    await expect(
      analyzeMealCloudHybrid({ text: "???" }, async () => ({ items: [] }), "Test Cloud"),
    ).rejects.toThrow();
  });

  it("conserve un repas partiellement résolu, ses portions et uniquement les totaux connus", async () => {
    const detection = cloudDetection();
    const res = await analyzeMealCloudHybrid({ text: "poulet et Schupfnudlen", custom_foods: LIBRARY }, async () => ({
      ...detection,
      items: [...detection.items, { name: "Schupfnudlen cuits", estimated_weight_g: 180, unit_count: 6, unit_weight_g: 30, unit_label: "pièce", calories: 9999, iron_mg: 999 }],
    }), "Test Cloud");
    expect(res.items).toHaveLength(2);
    expect(res.items[1]).toMatchObject({ name: "Schupfnudlen cuits", food_name: "Schupfnudlen cuits", estimated_weight_g: 180, unit_count: 6, unit_weight_g: 30, unit_label: "pièce", source: "unresolved", calories: 0, proteins: 0, carbs: 0, fats: 0 });
    expect(res.items[1].iron_mg).toBeUndefined();
    expect(res.total_summary.calories).toBe(330);
    expect(res.pipeline.sources.unresolved).toBe(1);
  });

  it("rejette un repas dont aucun aliment n'est résolu", async () => {
    await expect(analyzeMealCloudHybrid({ text: "inconnu" }, async () => ({ items: [{ name: "alimentxyz", estimated_weight_g: 100 }] }), "Test Cloud")).rejects.toThrow("Données nutritionnelles introuvables");
    expect(invoke).not.toHaveBeenCalled();
  });

  it("applique un choix personnel sans résolution ni complétion distante", async () => {
    const item = await resolveCloudChoice("Poulet rôti", 200, { custom_foods: LIBRARY });
    expect(item.calories).toBe(330);
    expect(invoke).not.toHaveBeenCalled();
  });

  it("réserve la décomposition prudente au prompt hybride", () => {
    const hybrid = buildCloudDetectionSystemContent();
    expect(hybrid).toContain("aucun double comptage");
    expect(hybrid).toContain("N'invente pas d'ingrédients cachés");
    expect(hybrid).toContain("Huile végétale");
    expect(buildSystemContent()).not.toContain("aucun double comptage");
  });
});
