import { queryLocalRows } from "@/services/local-db/sqlite-client";

export interface LocalCatalogRecord {
  id: string;
  source: string;
  name: string;
  per100: Record<string, number>;
}

export async function searchLocalFoodCatalog(
  query: string,
  limit = 10
): Promise<LocalCatalogRecord[]> {
  const cleanQuery = query.trim().replace(/['"*]/g, "");
  if (!cleanQuery) return [];

  const likePattern = `%${cleanQuery}%`;

  try {
    const rows = await queryLocalRows<{
      id: string;
      source: string;
      name: string;
      per100_json: string;
    }>(
      `SELECT id, source, name, per100_json 
       FROM food_reference_catalog 
       WHERE name LIKE ? OR aliases LIKE ? 
       LIMIT ?`,
      [likePattern, likePattern, limit]
    );


    return rows.map((r) => ({
      id: r.id,
      source: r.source,
      name: r.name,
      per100: JSON.parse(r.per100_json || "{}"),
    }));
  } catch (err) {
    console.warn("[FoodCatalogDb] Erreur recherche FTS5 :", err);
    return [];
  }
}
