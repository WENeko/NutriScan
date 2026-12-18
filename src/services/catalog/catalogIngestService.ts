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


const GITHUB_REPO = "WENeko/NutriScan";
const CATALOG_BASE_URL = `https://github.com/${GITHUB_REPO}/releases/download/nutrition-catalogs`;

export interface CatalogManifestChunk {
  file: string;
  url: string;
  sha256: string;
  bytes: number;
  count: number;
}

export interface CatalogManifestSource {
  name: string;
  source: string;
  revision: string;
  count: number;
  chunks: CatalogManifestChunk[];
}

export interface CatalogManifest {
  schemaVersion: number;
  generatedAt: string;
  sources: Record<string, CatalogManifestSource>;
}

/**
 * Décompresse un flux gzip en tableau JSON d'aliments normalisés.
 */
async function fetchAndDecompressGzip(url: string): Promise<NormalizedCatalogItem[]> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Échec téléchargement pack (${response.status})`);
  }

  // Utilise DecompressionStream standard du navigateur/WebView
  if (typeof DecompressionStream !== "undefined" && response.body) {
    const ds = new DecompressionStream("gzip");
    const decompressedStream = response.body.pipeThrough(ds);
    const text = await new Response(decompressedStream).text();
    return JSON.parse(text);
  }

  // Repli si le serveur a déjà décompressé la réponse
  return response.json();
}

/**
 * Télécharge et synchronise les sources nutritionnelles officielles depuis les releases GitHub.
 */
export async function syncCatalogSources(
  sourcesToSync: string[] = ["ciqual", "fsvo"],
  onProgress?: IngestProgressCallback
): Promise<number> {
  const manifestRes = await fetch(`${CATALOG_BASE_URL}/manifest.json`, {
    headers: { Accept: "application/json" },
  });

  if (!manifestRes.ok) {
    throw new Error(
      `Impossible de joindre le catalogue (statut ${manifestRes.status}). Vérifiez qu'une release 'nutrition-catalogs' existe sur GitHub.`
    );
  }

  const manifest: CatalogManifest = await manifestRes.json();
  let grandTotalInserted = 0;

  for (const sourceKey of sourcesToSync) {
    const sourceMeta = manifest.sources?.[sourceKey];
    if (!sourceMeta || !sourceMeta.chunks?.length) continue;

    const totalSourceItems = sourceMeta.count;
    let sourceProcessed = 0;

    for (const chunk of sourceMeta.chunks) {
      const chunkUrl = chunk.url || `${CATALOG_BASE_URL}/${chunk.file}`;
      const items = await fetchAndDecompressGzip(chunkUrl);

      const chunkSize = 200;
      for (let i = 0; i < items.length; i += chunkSize) {
        const batch = items.slice(i, i + chunkSize);
        await insertCatalogBatch(batch);
        sourceProcessed += batch.length;
        grandTotalInserted += batch.length;

        onProgress?.(sourceKey, sourceProcessed, totalSourceItems);
        // Cède le thread UI pour garder une interface fluide
        await new Promise((r) => setTimeout(r, 10));
      }
    }
  }

  return grandTotalInserted;
}

// Conserve l'ancien nom pour rétrocompatibilité
export const syncCiqualSource = (onProgress?: IngestProgressCallback) =>
  syncCatalogSources(["ciqual"], onProgress);
