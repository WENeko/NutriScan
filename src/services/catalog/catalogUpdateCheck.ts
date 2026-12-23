import { App } from "@capacitor/app";
import {
  fetchCatalogRevisionManifest,
  type CatalogRevisionManifest,
} from "@/services/catalog/catalogIngestService";

export const CATALOG_UPDATE_CHECK_INTERVAL_MS = 24 * 60 * 60 * 1000;

export const CATALOG_DISPLAY_NAMES: Record<string, string> = {
  ciqual: "CIQUAL (France)",
  fsvo: "FSVO / OSAV (Suisse)",
  usda: "USDA (États-Unis)",
  tfda: "TFDA (Taïwan)",
  off: "Open Food Facts",
  dsld: "NIH DSLD (compléments)",
};

export function formatOutdatedCatalogs(sources: string[]): string {
  const names = sources.map((source) => CATALOG_DISPLAY_NAMES[source] ?? source).join(", ");
  return sources.length === 1
    ? `Mise à jour disponible : ${names}`
    : `${sources.length} bases à actualiser : ${names}`;
}

const LAST_CHECK_KEY = "nutriscan_catalog_update_checked_at";
const CACHED_MANIFEST_KEY = "nutriscan_catalog_update_manifest";

export function getOutdatedCatalogSources(
  manifest: CatalogRevisionManifest,
  storage: Pick<Storage, "getItem"> = localStorage,
): string[] {
  return Object.entries(manifest.sources)
    .filter(([source, remote]) => {
      if (!remote || typeof remote.revision !== "string") return false;

      // Pour Open Food Facts : vérifier uniquement les révisions des pays réellement installés
      if (source === "off" && Array.isArray(remote.countries) && remote.countries.length > 0) {
        const installed = remote.countries.filter((c) =>
          Boolean(storage.getItem(`nutriscan_catalog_rev_off_${c.code}`))
        );
        if (installed.length > 0) {
          return installed.some(
            (c) => storage.getItem(`nutriscan_catalog_rev_off_${c.code}`) !== c.revision
          );
        }
      }

      const localRevision = storage.getItem(`nutriscan_catalog_rev_${source}`);
      return !!localRevision && localRevision !== remote.revision;
    })
    .map(([source]) => source);
}


function readCachedManifest(): CatalogRevisionManifest | null {
  try {
    const raw = localStorage.getItem(CACHED_MANIFEST_KEY);
    if (!raw) return null;
    const value: unknown = JSON.parse(raw);
    if (
      !value ||
      typeof value !== "object" ||
      typeof (value as CatalogRevisionManifest).generatedAt !== "string" ||
      !(value as CatalogRevisionManifest).sources ||
      typeof (value as CatalogRevisionManifest).sources !== "object"
    ) return null;
    return value as CatalogRevisionManifest;
  } catch {
    return null;
  }
}

export async function checkCatalogRevisions(now = Date.now()): Promise<string[]> {
  const cached = readCachedManifest();
  const lastCheck = localStorage.getItem(LAST_CHECK_KEY);
  const lastCheckedAt = lastCheck ? Number(lastCheck) : Number.NaN;
  if (
    Number.isFinite(lastCheckedAt) &&
    now - lastCheckedAt < CATALOG_UPDATE_CHECK_INTERVAL_MS
  ) {
    return cached ? getOutdatedCatalogSources(cached) : [];
  }

  // Store the attempt time before networking, so an offline device won't retry on every resume.
  localStorage.setItem(LAST_CHECK_KEY, String(now));
  const manifest = await fetchCatalogRevisionManifest();
  localStorage.setItem(CACHED_MANIFEST_KEY, JSON.stringify(manifest));
  return getOutdatedCatalogSources(manifest);
}

export function startCatalogUpdateChecks(onUpdate: (sources: string[]) => void) {
  let disposed = false;
  let running = false;
  let listener: { remove: () => Promise<void> } | undefined;

  const check = async () => {
    if (disposed || running) return;
    running = true;
    try {
      onUpdate(await checkCatalogRevisions());
    } catch (error) {
      console.warn("[catalogs] revision check failed", error);
    } finally {
      running = false;
    }
  };
  const onVisible = () => {
    if (document.visibilityState === "visible") void check();
  };
  document.addEventListener("visibilitychange", onVisible);
  void App.addListener("appStateChange", ({ isActive }) => {
    if (isActive) void check();
  }).then((handle) => {
    listener = handle;
    if (disposed) void handle.remove();
  }).catch((error) => console.warn("[catalogs] foreground listener failed", error));
  void check();

  return () => {
    disposed = true;
    document.removeEventListener("visibilitychange", onVisible);
    if (listener) void listener.remove();
  };
}
