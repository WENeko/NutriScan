import { queryLocalRows } from "@/services/local-db/sqlite-client";
import { normalizeSearch } from "@/utils/tolerant-search";

export interface LocalCatalogRecord {
  id: string;
  source: string;
  name: string;
  per100: Record<string, number>;
}

export const CATALOG_SOURCE_LABELS: Record<string, string> = {
  ciqual: "CIQUAL", fsvo: "FSVO", usda: "USDA", tfda: "TFDA", dsld: "DSLD", cnf: "FCÉN", off: "OFF",
};

/** Construit la clause tolérante : chaque mot (sans accent) doit figurer dans les alias normalisés. */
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

export async function searchLocalFoodCatalog(query: string, limit = 10): Promise<LocalCatalogRecord[]> {
  const search = buildCatalogSearch(query, limit);
  if (!search) return [];
  try {
    const rows = await queryLocalRows<{ id: string; source: string; name: string; per100_json: string }>(
      search.sql,
      search.params,
    );
    return rows.map((r) => ({ id: r.id, source: r.source, name: r.name, per100: JSON.parse(r.per100_json || "{}") }));
  } catch (err) {
    console.warn("[FoodCatalogDb] Erreur recherche catalogue :", err);
    return [];
  }
}
