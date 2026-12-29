import { queryLocalRows, executeLocalSql } from "@/services/local-db/sqlite-client";
import { normalizeName } from "@/services/hybrid/foodReferenceTable";
import { SOURCE_ID_MAP, SOURCE_KEY_BY_ID } from "@/services/local-db/foodCatalogDb";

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
  country?: string;
  countries?: string[];
}

export type IngestProgressCallback = (source: string, current: number, total: number) => void;

let schemaInitialization: Promise<void> | undefined;

/**
 * Initialisation non destructive : le schéma SQLite persiste entre les démarrages.
 * Un ancien format ou une lecture ambiguë ne doit jamais supprimer les catalogues.
 */
export async function ensureCompactCatalogSchema(): Promise<void> {
  if (!schemaInitialization) {
    schemaInitialization = (async () => {
      const columns = await queryLocalRows<{ name?: string; NAME?: string }>("PRAGMA table_info(food_reference_catalog)");
      const hasSourceId = columns.some((c) => String(c.name ?? c.NAME ?? "").trim().toLowerCase() === "source_id");
      if (columns.length > 0 && !hasSourceId) {
        // Si PRAGMA ne trouve pas source_id, vérifier si la colonne existe réellement
        let reallyHasSourceId = false;
        try {
          await queryLocalRows("SELECT source_id FROM food_reference_catalog LIMIT 0");
          reallyHasSourceId = true;
        } catch {
          reallyHasSourceId = false;
        }
        
        if (!reallyHasSourceId) {
          // L'ancienne table (v2026.12.20 ou antérieure) utilise un schéma incompatible sans source_id.
          // On purge l'ancien cache pour que le CREATE TABLE ci-dessous crée le schéma compact.
          await executeLocalSql("DROP TABLE IF EXISTS food_reference_catalog");
          await executeLocalSql("DROP TABLE IF EXISTS food_catalog_country");
        }
      }
      await executeLocalSql(`
        CREATE TABLE IF NOT EXISTS food_reference_catalog (
          id TEXT PRIMARY KEY,
          source_id INTEGER NOT NULL,
          name TEXT NOT NULL,
          aliases TEXT,
          energy_kcal REAL NOT NULL DEFAULT 0,
          proteins_g REAL NOT NULL DEFAULT 0,
          carbs_g REAL NOT NULL DEFAULT 0,
          fat_g REAL NOT NULL DEFAULT 0,
          fiber_g REAL,
          sodium_mg REAL,
          extra_blob TEXT
        ) WITHOUT ROWID;
      `);
      await executeLocalSql(`
        CREATE TABLE IF NOT EXISTS food_catalog_country (
          food_id TEXT NOT NULL,
          country TEXT NOT NULL,
          PRIMARY KEY (country, food_id)
        ) WITHOUT ROWID;
      `);
      await executeLocalSql("CREATE INDEX IF NOT EXISTS idx_food_catalog_name ON food_reference_catalog(name);");
      await executeLocalSql("CREATE INDEX IF NOT EXISTS idx_food_catalog_source ON food_reference_catalog(source_id);");
      await executeLocalSql("CREATE INDEX IF NOT EXISTS idx_food_country_food_id ON food_catalog_country(food_id);");
    })().catch((error) => {
      schemaInitialization = undefined;
      throw error;
    });
  }
  await schemaInitialization;
}

/**
 * Insère un lot d'aliments normalisés dans la table compacte et gère les pays multiples.
 */
export async function insertCatalogBatch(
  items: NormalizedCatalogItem[],
  country?: string | string[]
): Promise<void> {
  if (items.length === 0) return;
  
    // SQLite sur Android plafonne à 999 variables par requête (50 * 11 = 550)
  const MAX_BATCH_SIZE = 50;
  if (items.length > MAX_BATCH_SIZE) {
    for (let i = 0; i < items.length; i += MAX_BATCH_SIZE) {
      await insertCatalogBatch(items.slice(i, i + MAX_BATCH_SIZE), country);
    }
    return;
  }
  
  await ensureCompactCatalogSchema();

  const placeholders = items.map(() => "(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)").join(", ");
  const sql = `
    INSERT OR REPLACE INTO food_reference_catalog (
      id, source_id, name, aliases, energy_kcal, proteins_g, carbs_g, fat_g, fiber_g, sodium_mg, extra_blob
    )
    VALUES ${placeholders}
  `;

  const params: unknown[] = [];
  const countryLinks: [string, string][] = [];

  for (const item of items) {
    const aliasStr = [item.name, ...(item.aliases || []), item.brand]
      .filter(Boolean)
      .map(normalizeName)
      .join(" ");

    const p = item.per100 || item.perServing || {};
    const sourceId = SOURCE_ID_MAP[item.source] || 6;

    const extra: Record<string, number> = {};
    for (const [k, v] of Object.entries(p)) {
      if (!["energy-kcal", "proteins", "carbohydrates", "fat", "fiber", "sodium"].includes(k) && v != null) {
        extra[k] = v;
      }
    }

    params.push(
      item.id,
      sourceId,
      item.name,
      aliasStr || null,
      p["energy-kcal"] ?? 0,
      p.proteins ?? 0,
      p.carbohydrates ?? 0,
      p.fat ?? 0,
      p.fiber ?? null,
      p.sodium ?? null,
      Object.keys(extra).length > 0 ? JSON.stringify(extra) : null
    );

    const rawCountries: string[] = country
      ? Array.isArray(country)
        ? country
        : [country]
      : item.countries?.length
      ? item.countries
      : item.country
      ? [item.country]
      : [];

    for (const c of rawCountries) {
      const trimmed = c?.trim().toUpperCase();
      if (trimmed) {
        countryLinks.push([item.id, trimmed]);
      }
    }
  }

  await executeLocalSql(sql, params);

  if (countryLinks.length > 0) {
    const countryPlaceholders = countryLinks.map(() => "(?, ?)").join(", ");
    const countrySql = `INSERT OR IGNORE INTO food_catalog_country (food_id, country) VALUES ${countryPlaceholders}`;
    await executeLocalSql(countrySql, countryLinks.flat());
  }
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

export interface CatalogManifestCountry {
  code: string;
  name: string;
  count: number;
  revision: string;
  revisedAt: string;
  chunks: CatalogManifestChunk[];
}

export interface CatalogCountrySummary {
  code: string;
  name: string;
  count: number;
  revision: string;
  revisedAt: string;
}

export interface CatalogManifestSource {
  name: string;
  source: string;
  revision: string;
  count: number;
  chunks: CatalogManifestChunk[];
  countries?: CatalogManifestCountry[];
  checkedAt?: string;
}

export interface CatalogManifest {
  schemaVersion: number;
  generatedAt: string;
  sources: Record<string, CatalogManifestSource>;
}

export interface CatalogRevisionSource {
  revision: string;
  checkedAt: string;
  countries?: CatalogCountrySummary[];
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

  if (typeof DecompressionStream !== "undefined" && response.body) {
    const ds = new DecompressionStream("gzip");
    const decompressedStream = response.body.pipeThrough(ds);
    const text = await new Response(decompressedStream).text();
    return JSON.parse(text);
  }

  return response.json();
}

const countryRevisionKey = (code: string) => `nutriscan_catalog_rev_off_${code}`;
const countryDateKey = (code: string) => `nutriscan_catalog_date_off_${code}`;
const chunkProgressKey = (code: string, revision: string) =>
  `nutriscan_catalog_chunks_off_${code}_${revision}`;

function readCompletedChunks(code: string, revision: string): Set<string> {
  try {
    const value = JSON.parse(localStorage.getItem(chunkProgressKey(code, revision)) || "[]");
    return new Set(Array.isArray(value) ? value : []);
  } catch {
    return new Set();
  }
}

function markChunkCompleted(code: string, revision: string, sha256: string): void {
  const completed = readCompletedChunks(code, revision);
  completed.add(sha256);
  try {
    localStorage.setItem(chunkProgressKey(code, revision), JSON.stringify([...completed]));
  } catch {
    // La reprise recommencera simplement ce morceau si le stockage est indisponible.
  }
}

async function fetchChunkWithRetry(url: string): Promise<NormalizedCatalogItem[]> {
  let lastError: unknown;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      return await fetchAndDecompressGzip(url);
    } catch (error) {
      lastError = error;
      if (attempt < 2) {
        await new Promise((resolve) => setTimeout(resolve, 500 * 2 ** attempt));
      }
    }
  }
  throw lastError;
}

/**
 * Télécharge et synchronise les sources nutritionnelles officielles.
 */
export async function syncCatalogSources(
  sourcesToSync?: string[],
  onProgress?: IngestProgressCallback,
  country: string | string[] = "FR"
): Promise<number> {
  let wakeLock: WakeLockSentinel | null = null;
  const requestWakeLock = async () => {
    if (document.visibilityState !== "visible" || wakeLock) return;
    try {
      wakeLock = (await navigator.wakeLock?.request("screen")) || null;
    } catch {
      // Le verrou d'écran est une optimisation, jamais un prérequis.
    }
  };
  const onVisibilityChange = () => {
    if (document.visibilityState === "visible") void requestWakeLock();
  };
  document.addEventListener("visibilitychange", onVisibilityChange);
  await requestWakeLock();

  try {
  const manifestRes = await fetch(CATALOG_PACK_MANIFEST_URL, {
    headers: { Accept: "application/json" },
  });

  if (!manifestRes.ok) {
    throw new Error(
      `Impossible de joindre le catalogue (statut ${manifestRes.status}).`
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
    if (!sourceMeta) continue;
    const selectedCountries = Array.isArray(country) ? country : [country];
    const requestedPacks =
      sourceKey === "off"
        ? selectedCountries.map((code) => {
            const pack = sourceMeta.countries?.find(
              (entry) => entry.code === code.toUpperCase()
            );
            if (!pack) {
              throw new Error(`Aucun catalogue Open Food Facts disponible pour ${code}.`);
            }
            return pack;
          })
        : [];

    if (sourceKey !== "off") {
      try {
        if (localStorage.getItem(`nutriscan_catalog_rev_${sourceKey}`) === sourceMeta.revision) {
          continue;
        }
      } catch {
        // Sans révision locale, la source est simplement resynchronisée.
      }
    }

    let installedOffCountries: string[] = [];
    let legacyOffRevision: string | null = null;
    if (sourceKey === "off") {
      installedOffCountries = await getInstalledOffCountries();
      try {
        legacyOffRevision = localStorage.getItem("nutriscan_catalog_rev_off");
      } catch {
        // Stockage local indisponible : les packs demandés seront vérifiés normalement.
      }
    }

    const countryPacks = requestedPacks.filter((pack) => {
      let installedRevision: string | null = null;
      try {
        installedRevision = localStorage.getItem(countryRevisionKey(pack.code));
        if (
          !installedRevision &&
          installedOffCountries.includes(pack.code) &&
          legacyOffRevision === sourceMeta.revision
        ) {
          installedRevision = pack.revision;
          localStorage.setItem(countryRevisionKey(pack.code), pack.revision);
        }
      } catch {
        // Une révision illisible ne doit pas empêcher l'installation.
      }
      return installedRevision !== pack.revision;
    });

    const chunks =
      sourceKey === "off"
        ? countryPacks.flatMap((pack) =>
            pack.chunks.map((chunk) => ({ chunk, pack }))
          )
        : (sourceMeta.chunks || []).map((chunk) => ({ chunk, pack: undefined }));
    if (!chunks.length) {
      if (sourceKey === "off") {
        try {
          localStorage.setItem(`nutriscan_catalog_rev_off`, sourceMeta.revision);
          localStorage.setItem(
            `nutriscan_catalog_date_off`,
            sourceMeta.checkedAt || manifest.generatedAt
          );
        } catch {
          // Quota localStorage ignoré
        }
      }
      continue;
    }


    const totalSourceItems =
      sourceKey === "off"
        ? countryPacks.reduce((total, pack) => total + pack.count, 0)
        : sourceMeta.count;
    let sourceProcessed = 0;

    for (const { chunk, pack } of chunks) {
      const packCountry = pack?.code;
      if (pack && readCompletedChunks(pack.code, pack.revision).has(chunk.sha256)) {
        sourceProcessed += chunk.count;
        onProgress?.(sourceKey, sourceProcessed, totalSourceItems);
        continue;
      }

      const chunkUrl = chunk.url || `${CATALOG_BASE_URL}/${chunk.file}`;
      const items = await fetchChunkWithRetry(chunkUrl);

      const chunkSize = 50;
      for (let i = 0; i < items.length; i += chunkSize) {
        const batch = items.slice(i, i + chunkSize);
        await insertCatalogBatch(batch, packCountry);
        sourceProcessed += batch.length;
        grandTotalInserted += batch.length;

        onProgress?.(sourceKey, sourceProcessed, totalSourceItems);
        await new Promise((r) => setTimeout(r, 10));
      }
      if (pack) markChunkCompleted(pack.code, pack.revision, chunk.sha256);
    }

    for (const pack of countryPacks) {
      try {
        localStorage.setItem(countryRevisionKey(pack.code), pack.revision);
        localStorage.setItem(countryDateKey(pack.code), pack.revisedAt || manifest.generatedAt);
        localStorage.removeItem(chunkProgressKey(pack.code, pack.revision));
      } catch {
        // Quota localStorage ignoré
      }
    }

    try {
      let shouldStoreGlobalRevision = true;
      if (sourceKey === "off") {
        const installedAfterSync = new Set([
          ...installedOffCountries,
          ...countryPacks.map((pack) => pack.code),
        ]);
        shouldStoreGlobalRevision = [...installedAfterSync].every((code) => {
          const pack = sourceMeta.countries?.find((entry) => entry.code === code);
          return !!pack && localStorage.getItem(countryRevisionKey(code)) === pack.revision;
        });
      }
      if (shouldStoreGlobalRevision) {
        localStorage.setItem(`nutriscan_catalog_rev_${sourceKey}`, sourceMeta.revision);
        localStorage.setItem(
          `nutriscan_catalog_date_${sourceKey}`,
          sourceMeta.checkedAt || manifest.generatedAt
        );
      }
    } catch {
      // Quota localStorage ignoré
    }
  }

  window.dispatchEvent(new Event("nutriscan:catalogs-synced"));
  return grandTotalInserted;
  } finally {
    document.removeEventListener("visibilitychange", onVisibilityChange);
    try {
      await wakeLock?.release();
    } catch {
      // Le système peut déjà avoir libéré le verrou en arrière-plan.
    }
  }
}

export const syncCiqualSource = (onProgress?: IngestProgressCallback) =>
  syncCatalogSources(["ciqual"], onProgress);

export async function fetchCatalogManifest(): Promise<CatalogManifest> {
  const manifestRes = await fetch(CATALOG_PACK_MANIFEST_URL, {
    headers: { Accept: "application/json" },
    cache: "no-cache",
  });
  if (!manifestRes.ok) {
    throw new Error(`Impossible de joindre le catalogue (${manifestRes.status}).`);
  }
  return manifestRes.json();
}

export async function fetchCatalogRevisionManifest(): Promise<CatalogRevisionManifest> {
  const manifestRes = await fetch(CATALOG_REVISION_MANIFEST_URL, {
    headers: { Accept: "application/json" },
    cache: "no-cache",
  });

  if (!manifestRes.ok) {
    throw new Error(`Impossible de vérifier les révisions (${manifestRes.status}).`);
  }

  const text = await manifestRes.text();
  if (new TextEncoder().encode(text).byteLength >= 65536) {
    throw new Error("Le manifeste des pays dépasse la limite de 64 Ko.");
  }
  const manifest = JSON.parse(text) as CatalogRevisionManifest;
  return manifest;
}

export interface CatalogStorageStats {
  count: number;
  sizeBytes: number;
}

/**
 * Compte le nombre d'aliments et estime l'espace disque réel (en octets) par source.
 */
export async function getLocalCatalogStats(): Promise<Record<string, CatalogStorageStats>> {
  await ensureCompactCatalogSchema();
  try {
    const rows = await queryLocalRows<{ source_id: number; count: number; bytes: number }>(`
      SELECT 
        source_id,
        COUNT(*) as count,
        SUM(
          LENGTH(id) + LENGTH(name) + COALESCE(LENGTH(aliases), 0) + 
          40 + COALESCE(LENGTH(extra_blob), 0)
        ) as bytes
      FROM food_reference_catalog
      GROUP BY source_id
    `);

    const stats: Record<string, CatalogStorageStats> = {};
    for (const r of rows) {
      const key = SOURCE_KEY_BY_ID[r.source_id];
      if (key) {
        stats[key] = {
          count: r.count,
          sizeBytes: r.bytes || 0,
        };
      }
    }
    return stats;
  } catch (error) {
    console.error("Lecture des catalogues locaux impossible", error);
    throw error;
  }
}

export async function getLocalCatalogCounts(): Promise<Record<string, number>> {
  const stats = await getLocalCatalogStats();
  return Object.fromEntries(Object.entries(stats).map(([k, v]) => [k, v.count]));
}

/**
 * Retourne la liste des codes pays OFF actuellement présents en base locale.
 */
export async function getInstalledOffCountries(): Promise<string[]> {
  await ensureCompactCatalogSchema();
  try {
    const rows = await queryLocalRows<{ country: string }>(
      "SELECT DISTINCT country FROM food_catalog_country ORDER BY country ASC"
    );
    return rows.map((r) => r.country);
  } catch (error) {
    console.error("Lecture des pays installés impossible", error);
    throw error;
  }
}

/**
 * Supprime l'association d'un pays pour OFF et purge les fiches orphelines.
 */
export async function purgeOffCountry(country: string): Promise<void> {
  const normCountry = country.toUpperCase();

  await executeLocalSql(
    "DELETE FROM food_catalog_country WHERE country = ?",
    [normCountry]
  );

  await executeLocalSql(`
    DELETE FROM food_reference_catalog
    WHERE source_id = 6
      AND NOT EXISTS (
        SELECT 1 FROM food_catalog_country c
        WHERE c.food_id = food_reference_catalog.id
      )
  `);

  try {
    localStorage.removeItem(countryRevisionKey(normCountry));
    localStorage.removeItem(countryDateKey(normCountry));
    const prefix = `nutriscan_catalog_chunks_off_${normCountry}_`;
    Object.keys(localStorage)
      .filter((key) => key.startsWith(prefix))
      .forEach((key) => localStorage.removeItem(key));
  } catch {
    // Stockage local indisponible
  }

  window.dispatchEvent(new Event("nutriscan:catalogs-synced"));
}

/**
 * Purge complète d'une base entière.
 */
export async function purgeCatalogSource(sourceKey: string): Promise<void> {
  const sourceId = SOURCE_ID_MAP[sourceKey];
  if (!sourceId) return;

  if (sourceId === 6) {
    await executeLocalSql("DELETE FROM food_catalog_country");
    await executeLocalSql("DELETE FROM food_reference_catalog WHERE source_id = 6");
  } else {
    await executeLocalSql("DELETE FROM food_reference_catalog WHERE source_id = ?", [sourceId]);
  }

  try {
    if (sourceId === 6) {
      Object.keys(localStorage)
        .filter((key) => key.startsWith("nutriscan_catalog_rev_off_") ||
          key.startsWith("nutriscan_catalog_date_off_") ||
          key.startsWith("nutriscan_catalog_chunks_off_"))
        .forEach((key) => localStorage.removeItem(key));
    }
    localStorage.removeItem(`nutriscan_catalog_rev_${sourceKey}`);
    localStorage.removeItem(`nutriscan_catalog_date_${sourceKey}`);
  } catch {}

  window.dispatchEvent(new Event("nutriscan:catalogs-synced"));
}
