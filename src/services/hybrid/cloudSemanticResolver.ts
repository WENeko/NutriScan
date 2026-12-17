import { supabase } from "@/integrations/supabase/client";
import { NUTRIENTS_STD_LIST } from "@/utils/nutrition-logic";
import { FOOD_REFERENCE_TABLE, findFoodReference, isRawByDefault, cookedEquivalentOf } from "./foodReferenceTable";
import { CLOUD_FOOD_REFERENCES } from "./cloudFoodReferences";
import {
  matchLibraryFood,
  per100FromLibraryRow,
  resolveFoodItem,
  type FoodQuery,
  type ResolveOptions,
  type ResolutionSource,
  type ResolvedFoodItem,
} from "./nutritionResolver";

/**
 * Résolution du mode Cloud Hybride :
 * 1. Priorité 1 : Bibliothèque personnalisée de l'utilisateur (0 ms)
 * 2. Priorité 2 : Table de référence locale (CIQUAL / légumineuses / cuit) (0 ms)
 * 3. Fallback réseau : Edge Function `resolve-cloud-foods` uniquement pour les aliments non reconnus.
 */
export async function resolveCloudFoodItems(
  queries: FoodQuery[],
  opts: ResolveOptions = {},
): Promise<ResolvedFoodItem[]> {
  const nutrients = [...NUTRIENTS_STD_LIST, ...(opts.customNutrients ?? [])];
  const results: (ResolvedFoodItem | null)[] = new Array(queries.length).fill(null);
  const pendingIndices: number[] = [];

  // Étape 1 & 2 : Résolution locale immédiate sans réseau
  for (let i = 0; i < queries.length; i++) {
    const query = queries[i];

    // Bibliothèque personnelle
    const libRow = matchLibraryFood(query.name, opts.customFoods);
    if (libRow) {
      const per100 = per100FromLibraryRow(libRow, opts.customNutrients ?? []);
      results[i] = await resolveFoodItem(query, {
        ...opts,
        allowNetwork: false,
        allowMicroLlm: false,
        cloudRecord: { per100, source: "library", id: `library:${libRow.id ?? i}`, name: libRow.name || query.name },
      });
      continue;
    }

    // Table de référence locale
    const refMatch = findFoodReference(query.name);
    if (refMatch && refMatch.score >= 0.8) {
      let food = refMatch.food;
      if (opts.fromImage && isRawByDefault(food.id)) {
        food = cookedEquivalentOf(food.id) ?? food;
      }
      results[i] = await resolveFoodItem(query, {
        ...opts,
        allowNetwork: false,
        allowMicroLlm: false,
        cloudRecord: {
          per100: { ...(food.per100 as Record<string, number>) },
          source: "reference",
          id: `reference:${food.id}`,
          name: food.name,
        },
      });
      continue;
    }

    // Sinon, aliment à envoyer au résolveur distant
    pendingIndices.push(i);
  }

  // S'il ne reste aucun aliment non résolu, on retourne directement (0 ms de réseau !)
  if (pendingIndices.length === 0) {
    return results as ResolvedFoodItem[];
  }

  // Étape 3 : Résolution distante pour les aliments complexes ou inconnus
  const candidates = [
    ...(opts.customFoods ?? []).slice(0, 200).map((food, index) => ({
      id: `library:${index}`,
      name: String(food.name ?? ""),
      source: "library",
      per100: per100FromLibraryRow(food, opts.customNutrients ?? []),
    })),
    ...[...FOOD_REFERENCE_TABLE, ...CLOUD_FOOD_REFERENCES].map((food) => ({
      id: `reference:${food.id}`,
      name: food.name,
      aliases: food.aliases,
      source: "reference",
      per100: food.per100,
    })),
  ].filter((c) => c.name);

  const records = new Map<number, any>();
  for (let offset = 0; offset < pendingIndices.length; offset += 10) {
    const chunk = pendingIndices.slice(offset, offset + 10);
    const { data, error } = await supabase.functions.invoke("resolve-cloud-foods", {
      body: {
        items: chunk.map((origIdx, localIdx) => ({ index: origIdx, name: queries[origIdx].name })),
        candidates,
        nutrients: nutrients.map(({ key, label, unit }) => ({ key, label, unit })),
      },
    });
    if (error) throw error;
    if (data?.error) throw new Error(String(data.error));
    for (const record of data?.results ?? []) {
      records.set(record.index, record);
    }
  }

  const allowed = new Set(["calories", "proteins", "carbs", "fats", ...nutrients.map((n) => n.key)]);

  for (const idx of pendingIndices) {
    const query = queries[idx];
    const record = records.get(idx);
    const validSource = ["library", "reference", "openfoodfacts", "usda"].includes(record?.source);
    const per100 = Object.fromEntries(
      Object.entries(record?.per100 ?? {}).filter(
        ([key, value]) => allowed.has(key) && typeof value === "number" && Number.isFinite(value) && value >= 0,
      ),
    );
    const hasMacros = ["calories", "proteins", "carbs", "fats"].every((k) => per100[k] != null);

    results[idx] = await resolveFoodItem(query, {
      ...opts,
      allowNetwork: false,
      allowMicroLlm: false,
      cloudRecord:
        validSource && hasMacros
          ? {
              per100: per100 as Record<string, number>,
              source: record.source as ResolutionSource,
              id: String(record.id ?? ""),
              name: String(record.name ?? ""),
            }
          : null,
    });
  }

  return results as ResolvedFoodItem[];
}
