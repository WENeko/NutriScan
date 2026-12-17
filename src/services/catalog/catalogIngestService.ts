import { queryLocalRows, executeLocalSql } from "@/services/local-db/sqlite-client";
import { normalizeName } from "@/services/hybrid/foodReferenceTable";

export interface NormalizedCatalogItem {
  id: string;
  source: "ciqual" | "fsvo" | "usda" | "dsld" | "tfda" | "cnf";
  name: string;
  aliases: string[];
  per100: {
    calories: number;
    proteins: number;
    carbs: number;
    fats: number;
    [microKey: string]: number;
  };
}

export type IngestProgressCallback = (source: string, current: number, total: number) => void;

/**
 * Insère un lot d'aliments normalisés dans SQLite de manière transactionnelle.
 */
export async function insertCatalogBatch(items: NormalizedCatalogItem[]): Promise<void> {
  if (items.length === 0) return;

  // Construction d'un INSERT multi-lignes pour SQLite
  const valuesPlaceholders = items.map(() => "(?, ?, ?, ?, ?)").join(", ");
  const sql = `
    INSERT OR REPLACE INTO food_reference_catalog (id, source, name, aliases, per100_json)
    VALUES ${valuesPlaceholders}
  `;

  const params: any[] = [];
  for (const item of items) {
    const aliasStr = [item.name, ...item.aliases]
      .map(normalizeName)
      .filter(Boolean)
      .join(" ");

    params.push(
      item.id,
      item.source,
      item.name,
      aliasStr,
      JSON.stringify(item.per100)
    );
  }

  await executeLocalSql(sql, params);
}

/**
 * Télécharge et synchronise la base CIQUAL officielle en tâche de fond.
 */
export async function syncCiqualSource(onProgress?: IngestProgressCallback): Promise<number> {
  // Téléchargement du JSON normalisé pré-compilé de CIQUAL (hébergé sur CDN ou Edge Storage)
  const response = await fetch("https://data.nutriscan.app/catalog/ciqual.json", {
    headers: { "Accept": "application/json" }
  });

  if (!response.ok) throw new Error(`Erreur réseau CIQUAL: ${response.status}`);

  const rawItems: NormalizedCatalogItem[] = await response.json();
  const total = rawItems.length;
  const chunkSize = 200;

  for (let i = 0; i < total; i += chunkSize) {
    const chunk = rawItems.slice(i, i + chunkSize);
    await insertCatalogBatch(chunk);
    onProgress?.("ciqual", Math.min(i + chunkSize, total), total);
    // Cède la main au thread principal pour préserver les animations à 60 FPS
    await new Promise((r) => setTimeout(r, 10));
  }

  return total;
}
