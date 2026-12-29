import { Capacitor } from "@capacitor/core";
import { queryLocalRows } from "@/services/local-db/sqlite-client";
import { normalizeSearch } from "@/utils/tolerant-search";
import { scoreCatalogMatch } from "@/utils/trigram-search";

/** Read actual rows, never an installation marker; retry on each analysis. */
export async function hasDownloadedCatalogs(): Promise<boolean> {
  if (Capacitor.getPlatform() !== "android") return false;
  try {
    return (await queryLocalRows("SELECT 1 FROM food_reference_catalog LIMIT 1")).length > 0;
  } catch (error) {
    console.warn("[Catalogues] Lecture indisponible : repli cloud standard", error);
    return false;
  }
}

export interface LocalCatalogRecord {
  id: string;
  source: string;
  name: string;
  per100: Record<string, number>;
}

export const SOURCE_ID_MAP: Record<string, number> = {
  ciqual: 1,
  fsvo: 2,
  usda: 3,
  tfda: 4,
  dsld: 5,
  off: 6,
  cnf: 7,
};

export const SOURCE_KEY_BY_ID: Record<number, string> = Object.fromEntries(
  Object.entries(SOURCE_ID_MAP).map(([k, v]) => [v, k])
);

export const CATALOG_SOURCE_LABELS: Record<string, string> = {
  ciqual: "CIQUAL",
  fsvo: "FSVO",
  usda: "USDA",
  tfda: "TFDA",
  dsld: "DSLD",
  cnf: "FCÉN",
  off: "OFF",
};

const STOP_WORDS = new Set([
  "de", "des", "du", "le", "la", "les", "un", "une",
  "au", "aux", "et", "en", "pour", "avec", "sans", "sur",
  "sous", "par", "of", "the", "and", "with", "in", "to", "for", "d", "l", "a"
]);

/** Supprime les parenthèses de portions/qualificatifs et les caractères SQL parasites. */
export function cleanFoodQuery(query: string): string {
  return query.replace(/\s*\([^)]*\)/g, " ").replace(/['"*%_]/g, "").trim();
}

/** Extrait l'aliment principal avant les conjonctions d'accompagnement (aux, avec, et...). */
export function extractPrimaryFood(query: string): string {
  const cleaned = cleanFoodQuery(query);
  const parts = cleaned.split(/\s+(?:aux?|avec|et|garni(?:\s+de)?|facon)\s+/i);
  return parts[0]?.trim() || cleaned;
}

/** Singularisation pour correspondre aux entrées au singulier de CIQUAL et FSVO. */
export function stemCatalogToken(word: string): string {
  if (word.length <= 3) return word;
  if (word.endsWith("ees")) return word.slice(0, -2);
  if (word.endsWith("es") && word !== "pates") return word.slice(0, -1);
  if (word.endsWith("s") && !word.endsWith("ss") && !word.endsWith("is") && !word.endsWith("us") && word !== "pates") return word.slice(0, -1);
  if (word.endsWith("x") && (word.endsWith("eaux") || word.endsWith("aux"))) return word.slice(0, -1);
  return word;
}

/** Passe 1 : mots significatifs nettoyés et singularisés dans les alias. */
export function buildCatalogSearch(
  query: string,
  limit: number,
  country = "FR"
): { sql: string; params: unknown[] } | null {
  const raw = cleanFoodQuery(query);
  if (!raw) return null;
  const rawTokens = normalizeSearch(raw).split(" ").filter(Boolean);
  const filtered = rawTokens.filter((t) => !STOP_WORDS.has(t));
  const tokens = (filtered.length ? filtered : rawTokens).map(stemCatalogToken).slice(0, 6);
  const textWhere = tokens.length
    ? `(${tokens.map(() => "f.aliases LIKE ?").join(" AND ")}) OR f.name LIKE ?`
    : "f.name LIKE ?";

  return {
    sql: `SELECT f.id, f.source_id, f.name, f.energy_kcal, f.proteins_g, f.carbs_g, f.fat_g, f.fiber_g, f.sodium_mg, f.extra_blob
          FROM food_reference_catalog f
          WHERE (${textWhere})
            AND (
              f.source_id != 6
              OR EXISTS (
                SELECT 1 FROM food_catalog_country c
                WHERE c.food_id = f.id AND c.country = ?
              )
            )
          ORDER BY (CASE WHEN f.source_id = 6 THEN 1 ELSE 0 END), length(f.name) LIMIT ?`,
    params: [...tokens.map((t) => `%${t}%`), `%${raw}%`, country.toUpperCase(), limit],
  };
}

/** Passe de repli : racines des mots pivots (>= 3 lettres, hors mots vides). */
export function buildFallbackSearch(
  query: string,
  limit: number,
  country = "FR"
): { sql: string; params: unknown[] } | null {
  const raw = cleanFoodQuery(query);
  if (!raw) return null;
  const tokens = normalizeSearch(raw)
    .split(" ")
    .filter((t) => t.length >= 3 && !STOP_WORDS.has(t));
  const stems = tokens
    .map(stemCatalogToken)
    .map((t) => (t.length >= 5 ? t.slice(0, 4) : t.length >= 4 ? t.slice(0, 3) : t))
    .filter(Boolean)
    .slice(0, 4);
  if (!stems.length) return null;
  const where = stems.map(() => "f.aliases LIKE ?").join(" OR ");
  return {
    sql: `SELECT f.id, f.source_id, f.name, f.energy_kcal, f.proteins_g, f.carbs_g, f.fat_g, f.fiber_g, f.sodium_mg, f.extra_blob
          FROM food_reference_catalog f
          WHERE (${where})
            AND (
              f.source_id != 6
              OR EXISTS (
                SELECT 1 FROM food_catalog_country c
                WHERE c.food_id = f.id AND c.country = ?
              )
            )
          ORDER BY (CASE WHEN f.source_id = 6 THEN 1 ELSE 0 END), length(f.name) LIMIT ?`,
    params: [...stems.map((s) => `%${s}%`), country.toUpperCase(), limit],
  };
}

interface RawCatalogRow {
  id: string;
  source_id: number;
  name: string;
  energy_kcal: number;
  proteins_g: number;
  carbs_g: number;
  fat_g: number;
  fiber_g: number | null;
  sodium_mg: number | null;
  extra_blob: string | null;
}

export async function searchLocalFoodCatalog(
  query: string,
  limit = 10,
  country = "FR"
): Promise<LocalCatalogRecord[]> {
  const cleanQuery = cleanFoodQuery(query);
  if (!cleanQuery) return [];

  const candidateLimit = Math.max(limit * 4, 30);
  const search = buildCatalogSearch(cleanQuery, candidateLimit, country);
  if (!search) return [];

  try {
    const rowsMap = new Map<string, RawCatalogRow>();

    // 1. Extraction stricte sur la requête nettoyée
    const primaryRows = await queryLocalRows<RawCatalogRow>(search.sql, search.params);
    for (const r of primaryRows) {
      rowsMap.set(r.id, r);
    }

    // 2. Si peu de résultats, recherche sur l'aliment principal (ex: "Pommes de terre sautées")
    const primaryFood = extractPrimaryFood(cleanQuery);
    if (rowsMap.size < limit && primaryFood && primaryFood !== cleanQuery) {
      const primarySearch = buildCatalogSearch(primaryFood, candidateLimit, country);
      if (primarySearch) {
        const extraRows = await queryLocalRows<RawCatalogRow>(primarySearch.sql, primarySearch.params);
        for (const r of extraRows) {
          if (!rowsMap.has(r.id)) rowsMap.set(r.id, r);
        }
      }
    }

    // 3. Repli tolérant sur les racines (sans mots vides)
    if (rowsMap.size < limit) {
      const fallback = buildFallbackSearch(primaryFood || cleanQuery, candidateLimit, country);
      if (fallback) {
        const fallbackRows = await queryLocalRows<RawCatalogRow>(fallback.sql, fallback.params);
        for (const r of fallbackRows) {
          if (!rowsMap.has(r.id)) rowsMap.set(r.id, r);
        }
      }
    }

    if (rowsMap.size === 0) return [];

    // 4. Reclassement trigramme avec pondération des sources
    const candidates = Array.from(rowsMap.values());
    const scored = candidates.map((c) => ({
      row: c,
      score: scoreCatalogMatch(cleanQuery, {
        name: c.name,
        source: SOURCE_KEY_BY_ID[c.source_id] || "off",
      }),
    }));

    scored.sort((a, b) => {
      // Priorité aux bases officielles (CIQUAL, FSVO, USDA, FCÉN...) devant Open Food Facts (source_id = 6)
      const aIsOff = a.row.source_id === 6 ? 1 : 0;
      const bIsOff = b.row.source_id === 6 ? 1 : 0;
      if (aIsOff !== bIsOff) return aIsOff - bIsOff;
      return b.score - a.score;
    });

    return scored.slice(0, limit).map(({ row: r }) => {
      let extra: Record<string, number> = {};
      if (r.extra_blob) {
        try {
          extra = JSON.parse(r.extra_blob);
        } catch {}
      }
      return {
        id: r.id,
        source: SOURCE_KEY_BY_ID[r.source_id] || "off",
        name: r.name,
        per100: {
          "energy-kcal": r.energy_kcal,
          proteins: r.proteins_g,
          carbohydrates: r.carbs_g,
          fat: r.fat_g,
          ...(r.fiber_g != null ? { fiber: r.fiber_g } : {}),
          ...(r.sodium_mg != null ? { sodium: r.sodium_mg } : {}),
          ...extra,
        },
      };
    });
  } catch (err) {
    console.warn("[FoodCatalogDb] Erreur recherche catalogue :", err);
    return [];
  }
}
