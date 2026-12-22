import { useState, useEffect, useCallback } from "react";
import {
  fetchCatalogRevisionManifest,
  getLocalCatalogStats,
  getInstalledOffCountries,
  syncCatalogSources,
  purgeCatalogSource,
  purgeOffCountry,
  type CatalogRevisionManifest,
  type CatalogStorageStats,
} from "@/services/catalog/catalogIngestService";

export function useCatalogSync() {
  const [manifest, setManifest] = useState<CatalogRevisionManifest | null>(null);
  const [storageStats, setStorageStats] = useState<Record<string, CatalogStorageStats>>({});
  const [installedCountries, setInstalledCountries] = useState<string[]>([]);
  const [syncingSource, setSyncingSource] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState<{ current: number; total: number } | null>(null);

  const refreshData = useCallback(async () => {
    try {
      const [stats, countries] = await Promise.all([
        getLocalCatalogStats(),
        getInstalledOffCountries(),
      ]);
      setStorageStats(stats);
      setInstalledCountries(countries);

      try {
        const remoteManifest = await fetchCatalogRevisionManifest();
        setManifest(remoteManifest);
      } catch {
        // Mode hors-ligne toléré
      }
    } catch (err: any) {
      setError(err?.message || "Erreur de lecture des bases locales");
    }
  }, []);

  const syncSingleSource = async (sourceKey: string, country: string | string[] = "FR") => {
    if (syncingSource) return;
    setSyncingSource(sourceKey);
    setError(null);
    setProgress(null);

    try {
      await syncCatalogSources(
        [sourceKey],
        (_src, current, total) => {
          setProgress({ current, total });
        },
        country
      );
      await refreshData();
    } catch (err: any) {
      setError(err?.message || `Erreur lors de la mise à jour de ${sourceKey}`);
    } finally {
      setSyncingSource(null);
      setProgress(null);
    }
  };

  const deleteSource = async (sourceKey: string) => {
    if (syncingSource) return;
    setError(null);
    try {
      await purgeCatalogSource(sourceKey);
      await refreshData();
    } catch (err: any) {
      setError(err?.message || `Erreur lors de la suppression de ${sourceKey}`);
    }
  };

  const deleteCountry = async (country: string) => {
    if (syncingSource) return;
    setError(null);
    try {
      await purgeOffCountry(country);
      await refreshData();
    } catch (err: any) {
      setError(err?.message || `Erreur lors de la suppression du pays ${country}`);
    }
  };

  useEffect(() => {
    void refreshData();
  }, [refreshData]);

  const localCounts = Object.fromEntries(
    Object.entries(storageStats).map(([k, v]) => [k, v.count])
  );
  const totalCatalogCount = Object.values(storageStats).reduce((acc, c) => acc + c.count, 0);
  const totalSizeBytes = Object.values(storageStats).reduce((acc, c) => acc + c.sizeBytes, 0);

  return {
    manifest,
    storageStats,
    localCounts,
    installedCountries,
    totalCatalogCount,
    totalSizeBytes,
    syncingSource,
    progress,
    error,
    syncSingleSource,
    deleteSource,
    deleteCountry,
    refreshData,
  };
}
