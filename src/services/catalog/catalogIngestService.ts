import { queryLocalRows, executeLocalSql } from "@/services/local-db/sqlite-client";
import { normalizeName } from "@/services/hybrid/foodReferenceTable";
import { SOURCE_ID_MAP } from "@/services/local-db/foodCatalogDb";

export interface NormalizedCatalogItem {
  id: string;
  source: "ciqual" | "fsvo" | "usda" | "dsld" | "tfda" | "cnf" | "off";
  name: string;
  aliases?: string[];
  brand?: string;
  barcode?: string;
  kind?: "food" | "supplement";
  per100?: Record<string, number>;
  perServing?: Record<string, number>;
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
    const aliasStr = [item.name, ...(item.aliases || []), item.brand]
      .filter(Boolean)
      .map(normalizeName)
      .join(" ");

    const nutrientValues = item.per100 || item.perServing || {};

    params.push(
      item.id,
      item.source,
      item.name,
      aliasStr,
      JSON.stringify(nutrientValues)
    );
  }


  await executeLocalSql(sql, params);
}


const GITHUB_REPO = "WENeko/NutriScan";
const CATALOG_BASE_URL = `https://raw.githubusercontent.com/${GITHUB_REPO}/catalogs-dist`;
const CATALOG_PACK_MANIFEST_URL = `${CATALOG_BASE_URL}/catalogs.json`;
const CATALOG_REVISION_MANIFEST_URL = `${CATALOG_BASE_URL}/manifest.json`;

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

export interface CatalogRevisionSource {
  revision: string;
  checkedAt: string;
}

export interface CatalogRevisionManifest {
  schemaVersion: number;
  generatedAt: string;
  sources: Record<string, CatalogRevisionSource>;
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
  sourcesToSync?: string[],
  onProgress?: IngestProgressCallback
): Promise<number> {
  const manifestRes = await fetch(CATALOG_PACK_MANIFEST_URL, {
    headers: { Accept: "application/json" },
  });

  if (!manifestRes.ok) {
    throw new Error(
      `Impossible de joindre le catalogue (statut ${manifestRes.status}). Vérifiez qu'une release 'nutrition-catalogs' existe sur GitHub.`
    );
  }

  const manifest: CatalogManifest = await manifestRes.json();
  let grandTotalInserted = 0;

  const targetSources =
    sourcesToSync && sourcesToSync.length > 0
      ? sourcesToSync
      : Object.keys(manifest.sources || {});

  for (const sourceKey of targetSources) {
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

    // Enregistrement de la révision locale après succès
    try {
      localStorage.setItem(`nutriscan_catalog_rev_${sourceKey}`, sourceMeta.revision);
      localStorage.setItem(
        `nutriscan_catalog_date_${sourceKey}`,
        (sourceMeta as any).checkedAt || manifest.generatedAt
      );
    } catch {
      // Ignorer les erreurs éventuelles de quota localStorage
    }
  }

  window.dispatchEvent(new Event("nutriscan:catalogs-synced"));
  return grandTotalInserted;
}

// Conserve l'ancien nom pour rétrocompatibilité
export const syncCiqualSource = (onProgress?: IngestProgressCallback) =>
  syncCatalogSources(["ciqual"], onProgress);

/**
 * Récupère le manifeste distant décrivant les catalogues et leurs révisions.
 */
export async function fetchCatalogManifest(): Promise<CatalogManifest> {
  const manifestRes = await fetch(CATALOG_PACK_MANIFEST_URL, {
    headers: { Accept: "application/json" },
  });

  if (!manifestRes.ok) {
    throw new Error(
      `Impossible de joindre le catalogue (statut ${manifestRes.status}). Vérifiez votre connexion.`
    );
  }

  return manifestRes.json();
}

/**
 * Récupère le manifeste compact des révisions, sans les métadonnées des packs.
 */
export async function fetchCatalogRevisionManifest(): Promise<CatalogRevisionManifest> {
  const manifestRes = await fetch(CATALOG_REVISION_MANIFEST_URL, {
    headers: { Accept: "application/json" },
    cache: "no-cache",
  });

  if (!manifestRes.ok) {
    throw new Error(`Impossible de vérifier les révisions des catalogues (statut ${manifestRes.status}).`);
  }

  const text = await manifestRes.text();
  if (new TextEncoder().encode(text).byteLength >= 1024) {
    throw new Error("Le manifeste compact des catalogues dépasse la limite de 1 Ko.");
  }
  const manifest: unknown = JSON.parse(text);
  if (
    !manifest ||
    typeof manifest !== "object" ||
    typeof (manifest as CatalogRevisionManifest).generatedAt !== "string" ||
    !(manifest as CatalogRevisionManifest).sources ||
    typeof (manifest as CatalogRevisionManifest).sources !== "object"
  ) {
    throw new Error("Le manifeste compact des catalogues est invalide.");
  }

  return manifest as CatalogRevisionManifest;
}

/**
 * Compte le nombre d'aliments stockés en local dans SQLite par source.
 */
export async function getLocalCatalogCounts(): Promise<Record<string, number>> {
  try {
    const rows = await queryLocalRows<{ source: string; count: number }>(
      "SELECT source, COUNT(*) as count FROM food_reference_catalog GROUP BY source"
    );
    const counts: Record<string, number> = {};
    for (const r of rows) {
      counts[r.source] = r.count;
    }
    return counts;
  } catch {
    return {};
  }
}

/**
 * Supprime l'association d'un pays pour OFF et purge les fiches orphelines sans toucher aux autres bases.
 */
export async function purgeOffCountry(country: string): Promise<void> {
  const normCountry = country.toUpperCase();

  // 1. Supprime la liaison pays
  await executeLocalSql(
    "DELETE FROM food_catalog_country WHERE country = ?",
    [normCountry]
  );

  // 2. Purge strictement les orphelins OFF (source_id = 6) avec NOT EXISTS
  await executeLocalSql(`
    DELETE FROM food_reference_catalog
    WHERE source_id = 6
      AND NOT EXISTS (
        SELECT 1 FROM food_catalog_country c
        WHERE c.food_id = food_reference_catalog.id
      )
  `);

  window.dispatchEvent(new Event("nutriscan:catalogs-synced"));
}

/**
 * Purge complète d'une base générique entière (ex: CIQUAL, FSVO).
 */
export async function purgeCatalogSource(sourceKey: string): Promise<void> {
  const sourceId = SOURCE_ID_MAP[sourceKey];
  if (!sourceId) return;

  if (sourceId === 6) {
    // Purge totale OFF
    await executeLocalSql("DELETE FROM food_catalog_country");
    await executeLocalSql("DELETE FROM food_reference_catalog WHERE source_id = 6");
  } else {
    // Bases génériques
    await executeLocalSql("DELETE FROM food_reference_catalog WHERE source_id = ?", [sourceId]);
  }

  window.dispatchEvent(new Event("nutriscan:catalogs-synced"));
}

