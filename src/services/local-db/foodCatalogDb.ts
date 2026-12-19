import { queryLocalRows } from "@/services/local-db/sqlite-client";
import { normalizeSearch } from "@/utils/tolerant-search";
import { scoreCatalogMatch } from "@/utils/trigram-search";

export interface LocalCatalogRecord {
  id: string;
  source: string;
  name: string;
  per100: Record<string, number>;
}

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
export function buildCatalogSearch(query: string, limit: number): { sql: string; params: unknown[] } | null {
  const raw = cleanFoodQuery(query);
  if (!raw) return null;
  const rawTokens = normalizeSearch(raw).split(" ").filter(Boolean);
  const filtered = rawTokens.filter((t) => !STOP_WORDS.has(t));
  const tokens = (filtered.length ? filtered : rawTokens).map(stemCatalogToken).slice(0, 6);
  const where = tokens.length
    ? `(${tokens.map(() => "aliases LIKE ?").join(" AND ")}) OR name LIKE ?`
    : "name LIKE ?";
  return {
    sql: `SELECT id, source, name, per100_json FROM food_reference_catalog WHERE ${where} ORDER BY length(name) LIMIT ?`,
    params: [...tokens.map((t) => `%${t}%`), `%${raw}%`, limit],
  };
}

/** Passe de repli : racines des mots pivots (>= 3 lettres, hors mots vides). */
export function buildFallbackSearch(query: string, limit: number): { sql: string; params: unknown[] } | null {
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
  const where = stems.map(() => "aliases LIKE ?").join(" OR ");
  return {
    sql: `SELECT id, source, name, per100_json FROM food_reference_catalog WHERE ${where} ORDER BY length(name) LIMIT ?`,
    params: [...stems.map((s) => `%${s}%`), limit],
  };
}

interface RawCatalogRow {
  id: string;
  source: string;
  name: string;
  per100_json: string;
}

export async function searchLocalFoodCatalog(query: string, limit = 10): Promise<LocalCatalogRecord[]> {
  const cleanQuery = cleanFoodQuery(query);
  if (!cleanQuery) return [];

  const candidateLimit = Math.max(limit * 4, 30);
  const search = buildCatalogSearch(cleanQuery, candidateLimit);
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
      const primarySearch = buildCatalogSearch(primaryFood, candidateLimit);
      if (primarySearch) {
        const extraRows = await queryLocalRows<RawCatalogRow>(primarySearch.sql, primarySearch.params);
        for (const r of extraRows) {
          if (!rowsMap.has(r.id)) rowsMap.set(r.id, r);
        }
      }
    }

    // 3. Repli tolérant sur les racines (sans mots vides)
    if (rowsMap.size < limit) {
      const fallback = buildFallbackSearch(primaryFood || cleanQuery, candidateLimit);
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
      score: scoreCatalogMatch(cleanQuery, c),
    }));

    scored.sort((a, b) => b.score - a.score);

    return scored.slice(0, limit).map(({ row: r }) => ({
      id: r.id,
      source: r.source,
      name: r.name,
      per100: JSON.parse(r.per100_json || "{}"),
    }));
  } catch (err) {
    console.warn("[FoodCatalogDb] Erreur recherche catalogue :", err);
    return [];
  }
}
