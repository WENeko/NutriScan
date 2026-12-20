import { useEffect, useState } from "react";
import {
  getOutdatedCatalogSources,
  startCatalogUpdateChecks,
} from "@/services/catalog/catalogUpdateCheck";
import type { CatalogRevisionManifest } from "@/services/catalog/catalogIngestService";

const CACHED_MANIFEST_KEY = "nutriscan_catalog_update_manifest";

function readCachedOutdatedSources(): string[] {
  try {
    const raw = localStorage.getItem(CACHED_MANIFEST_KEY);
    if (!raw) return [];
    const manifest = JSON.parse(raw) as CatalogRevisionManifest;
    return getOutdatedCatalogSources(manifest);
  } catch {
    return [];
  }
}

export function useCatalogUpdateCheck() {
  const [outdatedSources, setOutdatedSources] = useState(readCachedOutdatedSources);

  useEffect(() => {
    const stopChecking = startCatalogUpdateChecks(setOutdatedSources);
    const onCatalogsSynced = () => setOutdatedSources(readCachedOutdatedSources());
    window.addEventListener("nutriscan:catalogs-synced", onCatalogsSynced);
    return () => {
      stopChecking();
      window.removeEventListener("nutriscan:catalogs-synced", onCatalogsSynced);
    };
  }, []);

  return outdatedSources;
}
