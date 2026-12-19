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

/** Passe 1 : chaque mot (sans accent) doit figurer dans les alias. */
export function buildCatalogSearch(query: string, limit: number): { sql: string; params: unknown[] } | null {
  const raw = query.trim().replace(/['"*%_]/g, "");
  if (!raw) return null;
  const tokens = normalizeSearch(raw).split(" ").filter(Boolean).slice(0, 6);
  const where = tokens.length
    ? `(${tokens.map(() => "aliases LIKE ?").join(" AND ")}) OR name LIKE ?`
    : "name LIKE ?";
  return {
    sql: `SELECT id, source, name, per100_json FROM food_reference_catalog WHERE ${where} ORDER BY length(name) LIMIT ?`,
    params: [...tokens.map((t) => `%${t}%`), `%${raw}%`, limit],
  };
}

/** Passe 2 : repli sur les racines des mots (fautes de frappe ou saisie partielle). */
export function buildFallbackSearch(query: string, limit: number): { sql: string; params: unknown[] } | null {
  const raw = query.trim().replace(/['"*%_]/g, "");
  if (!raw) return null;
  const tokens = normalizeSearch(raw).split(" ").filter(Boolean);
  const stems = tokens
    .map((t) => (t.length >= 5 ? t.slice(0, 4) : t.length >= 4 ? t.slice(0, 3) : t))
    .filter(Boolean)
    .slice(0, 4);
  if (!stems.length) return null;
  const where = stems.map(() => "aliases LIKE ?").join(" OR ");
  return {
    sql: `SELECT id, source, name, per100_json FROM food_reference_catalog WHERE ${where} LIMIT ?`,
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
  const candidateLimit = Math.max(limit * 4, 30);
  const search = buildCatalogSearch(query, candidateLimit);
  if (!search) return [];

  try {
    const rowsMap = new Map<string, RawCatalogRow>();

    // 1. Extraction stricte
    const primaryRows = await queryLocalRows<RawCatalogRow>(search.sql, search.params);
    for (const r of primaryRows) {
      rowsMap.set(r.id, r);
    }

    // 2. Repli tolérant si peu de candidats
    if (rowsMap.size < limit) {
      const fallback = buildFallbackSearch(query, candidateLimit);
      if (fallback) {
        const fallbackRows = await queryLocalRows<RawCatalogRow>(fallback.sql, fallback.params);
        for (const r of fallbackRows) {
          if (!rowsMap.has(r.id)) {
            rowsMap.set(r.id, r);
          }
        }
      }
    }

    if (rowsMap.size === 0) return [];

    // 3. Reclassement trigramme avec pondération des sources
    const candidates = Array.from(rowsMap.values());
    const scored = candidates.map((c) => ({
      row: c,
      score: scoreCatalogMatch(query, c),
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
