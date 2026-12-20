import { useState, useEffect, useCallback } from "react";
import {
  fetchCatalogRevisionManifest,
  getLocalCatalogCounts,
  syncCatalogSources,
  CatalogRevisionManifest,
} from "@/services/catalog/catalogIngestService";

export function useCatalogSync() {
  const [manifest, setManifest] = useState<CatalogRevisionManifest | null>(null);
  const [localCounts, setLocalCounts] = useState<Record<string, number>>({});
  const [syncingSource, setSyncingSource] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState<{ current: number; total: number } | null>(null);

  const refreshData = useCallback(async () => {
    try {
      const counts = await getLocalCatalogCounts();
      setLocalCounts(counts);

      try {
        const remoteManifest = await fetchCatalogRevisionManifest();
        setManifest(remoteManifest);
      } catch {
        // Manifeste distant inaccessible (hors-ligne), les comptes locaux restent opérationnels
      }
    } catch (err: any) {
      setError(err?.message || "Erreur de lecture des bases locales");
    }
  }, []);

  const syncSingleSource = async (sourceKey: string) => {
    if (syncingSource) return;
    setSyncingSource(sourceKey);
    setError(null);
    setProgress(null);

    try {
      await syncCatalogSources([sourceKey], (_src, current, total) => {
        setProgress({ current, total });
      });
      await refreshData();
    } catch (err: any) {
      setError(err?.message || `Erreur lors de la mise à jour de ${sourceKey}`);
    } finally {
      setSyncingSource(null);
      setProgress(null);
    }
  };

  useEffect(() => {
    void refreshData();
  }, [refreshData]);

  const totalCatalogCount = Object.values(localCounts).reduce((acc, c) => acc + c, 0);

  return {
    manifest,
    localCounts,
    totalCatalogCount,
    syncingSource,
    progress,
    error,
    syncSingleSource,
    refreshData,
  };
}
