import { supabase } from "@/integrations/supabase/client";
import { NUTRIENTS_STD_LIST, computeAtwaterEnergy } from "@/utils/nutrition-logic";
import { FOOD_REFERENCE_TABLE, normalizeName, cookedEquivalentOf, isRawByDefault } from "./foodReferenceTable";
import { stemCatalogToken } from "@/services/local-db/foodCatalogDb";
import { searchGuardedCatalog } from "./catalogGuard";
import { CLOUD_FOOD_REFERENCES } from "./cloudFoodReferences";
import {
  per100FromLibraryRow,
  resolveFoodItem,
  type FoodQuery,
  type ResolveOptions,
  type ResolutionSource,
  type ResolvedFoodItem,
} from "./nutritionResolver";

/**
 * Voie de résolution sémantique Cloud Hybride :
 * L'IA distante compare les noms détectés uniquement aux IDs/noms des candidats
 * autorisés (bibliothèque perso + tables de référence). Les chiffres proviennent
 * exclusivement des fiches existantes, et les correspondances incertaines restent non résolues.
 */
export async function resolveCloudFoodItems(
  queries: FoodQuery[],
  opts: ResolveOptions = {},
): Promise<ResolvedFoodItem[]> {
  const nutrients = [...NUTRIENTS_STD_LIST, ...(opts.customNutrients ?? [])];

  // Chemin exclusivement local du mode hybride : aucun appel de sélection IA.
  if (opts.allowNetwork === false) {
    return Promise.all(queries.map(async (query) => {
      const normalized = normalizeName(query.name);
      const library = (opts.customFoods ?? []).find((food) => normalizeName(String(food.name ?? "")) === normalized);
      let record: ResolveOptions["cloudRecord"] = null;
      if (library) {
        record = { id: `library:${(opts.customFoods ?? []).indexOf(library)}`, name: library.name, source: "library", per100: per100FromLibraryRow(library, opts.customNutrients ?? []) };
      } else {
        let reference = [...FOOD_REFERENCE_TABLE, ...CLOUD_FOOD_REFERENCES].find((food) =>
          [food.name, ...food.aliases].some((alias) => normalizeName(alias) === normalized));
        if (reference && opts.fromImage && isRawByDefault(reference.id)) {
          reference = cookedEquivalentOf(reference.id) ?? undefined;
        }
        if (reference) {
          record = { id: reference.id, name: reference.name, source: "reference", per100: { ...reference.per100 } };
        } else {
          const hits = await searchGuardedCatalog(query.name, 12, !!opts.fromImage).catch(() => []);
          const hit = hits.find((candidate) => localNameMatches(query.name, candidate.name));
          if (hit) record = { id: hit.id, name: hit.name, source: "reference", per100: hit.per100 };
        }
      }
      // Fiche officielle sans énergie (ex. CIQUAL déjà téléchargé) : énergie dérivée de ses macros mesurées.
      if (record && !Number.isFinite(record.per100.calories) && ["proteins", "carbs", "fats"].every((key) => Number.isFinite(record!.per100[key]))) {
        const m = record.per100;
        record = { ...record, per100: { ...m, calories: computeAtwaterEnergy({ proteins: m.proteins, carbs: m.carbs, fats: m.fats, fiber: m.fiber, polyols: m.polyols }) } };
      }
      if (record && !["calories", "proteins", "carbs", "fats"].every((key) =>
        typeof record!.per100[key] === "number" && Number.isFinite(record!.per100[key]) && record!.per100[key] >= 0)) record = null;
      return resolveFoodItem(query, { ...opts, allowNetwork: false, allowMicroLlm: false, cloudRecord: record });
    }));
  }

  // Candidats pertinents issus des bases officielles téléchargées en SQLite local
  const catalogHits = await Promise.all(
    queries.map((q) => searchGuardedCatalog(q.name, 5, !!opts.fromImage).catch(() => []))
  );
  const localCatalogCandidates = catalogHits.flat().map((hit) => ({
    id: `reference:${hit.id}`,
    name: hit.name,
    source: "reference" as const,
    per100: hit.per100,
  }));

  const seenIds = new Set<string>();
  const candidates = [
    ...(opts.customFoods ?? []).slice(0, 100).map((food, index) => ({
      id: `library:${index}`,
      name: String(food.name ?? ""),
      source: "library" as const,
      per100: per100FromLibraryRow(food, opts.customNutrients ?? []),
    })),
    ...[...FOOD_REFERENCE_TABLE, ...CLOUD_FOOD_REFERENCES].map((food) => ({
      id: `reference:${food.id}`,
      name: food.name,
      aliases: food.aliases,
      source: "reference" as const,
      per100: food.per100,
    })),
    ...localCatalogCandidates,
  ].filter((c) => {
    if (!c.name || seenIds.has(c.id)) return false;
    seenIds.add(c.id);
    return true;
  }).slice(0, 280);

  const records = new Map<number, any>();

  for (let offset = 0; offset < queries.length; offset += 10) {
    const chunk = queries.slice(offset, offset + 10);
    const { data, error } = await supabase.functions.invoke("resolve-cloud-foods", {
      body: {
        items: chunk.map((q, i) => ({ index: offset + i, name: q.name })),
        candidates,
        nutrients: nutrients.map(({ key, label, unit }) => ({ key, label, unit })),
      },
    });

    if (error) throw error;
    if (data?.error) throw new Error(String(data.error));

    for (const record of data?.results ?? []) {
      if (records.has(record.index)) throw new Error("Réponse nutritionnelle ambiguë.");
      records.set(record.index, record);
    }
  }

  const allowed = new Set(["calories", "proteins", "carbs", "fats", ...nutrients.map((n) => n.key)]);

  return Promise.all(
    queries.map((query, index) => {
      const record = records.get(index);
      const validSource = ["library", "reference", "openfoodfacts", "usda"].includes(record?.source);
      const per100 = Object.fromEntries(
        Object.entries(record?.per100 ?? {}).filter(
          ([key, value]) => allowed.has(key) && typeof value === "number" && Number.isFinite(value) && value >= 0,
        ),
      );
      const hasMacros = ["calories", "proteins", "carbs", "fats"].every((k) => per100[k] != null);

      return resolveFoodItem(query, {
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
    }),
  );
  }

/** Validation prudente, distincte du classement tolérant de la recherche manuelle. */
export function localNameMatches(query: string, candidate: string): boolean {
  const q = normalizeName(query);
  const c = normalizeName(candidate);
  if (q === c) return true;
  const raw = /\b(cru|crue|crus|crues|sec|secs|seche|seches|raw|dry|uncooked)\b/;
  const cooked = /\b(cuit|cuite|cuits|cuites|cooked|bouilli|bouillie|saute|sautee|roti|rotie)\b/;
  if ((raw.test(q) && cooked.test(c)) || (cooked.test(q) && raw.test(c))) return false;
  const ignored = new Set(["de", "des", "du", "le", "la", "les", "a", "au", "aux", "et", "en", "d", "l"]);
  const words = (name: string) => name.split(" ").filter((word) => word && !ignored.has(word))
    .map(stemCatalogToken).map((word) => word.replace(/^(saute|roti|cuit|bouilli|grille|sech)e?$/, "$1"));
  const expected = words(q);
  const available = new Set(words(c));
  // « pomme » ne désigne pas une pomme de terre ; ne pas ajouter un mélange.
  if (expected.includes("pomme") && available.has("terre") !== expected.includes("terre")) return false;
  if (/\b(et|avec|aux)\b/.test(c) && !/\b(et|avec|aux)\b/.test(q)) return false;
  return expected.length > 0 && expected.every((word) => available.has(word));
}
