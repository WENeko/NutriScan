import { useState, useEffect, useCallback, useRef } from "react";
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

interface PendingSync {
  sourceKey: string;
  country: string | string[];
}

export function useCatalogSync() {
  const [manifest, setManifest] = useState<CatalogRevisionManifest | null>(null);
  const [storageStats, setStorageStats] = useState<Record<string, CatalogStorageStats>>({});
  const [installedCountries, setInstalledCountries] = useState<string[]>([]);
  const [syncingSource, setSyncingSource] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState<{ current: number; total: number } | null>(null);
  const syncingRef = useRef(false);
  const pendingSyncRef = useRef<PendingSync | null>(null);
  const resumeOnForegroundRef = useRef(false);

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

  const runSync = useCallback(async (request: PendingSync) => {
    if (syncingRef.current) return;
    syncingRef.current = true;
    setSyncingSource(request.sourceKey);
    setError(null);
    setProgress(null);
    resumeOnForegroundRef.current = false;

    try {
      await syncCatalogSources(
        [request.sourceKey],
        (_src, current, total) => setProgress({ current, total }),
        request.country
      );
      pendingSyncRef.current = null;
      await refreshData();
    } catch (err: any) {
      resumeOnForegroundRef.current = true;
      setError(err?.message || `Erreur lors de la mise à jour de ${request.sourceKey}`);
    } finally {
      syncingRef.current = false;
      setSyncingSource(null);
      setProgress(null);
    }
  }, [refreshData]);

  const syncSingleSource = useCallback(async (sourceKey: string, country: string | string[] = "FR") => {
    if (syncingRef.current) return;
    const request = { sourceKey, country };
    pendingSyncRef.current = request;
    await runSync(request);
  }, [runSync]);

  useEffect(() => {
    const resume = () => {
      if (
        document.visibilityState === "visible" &&
        resumeOnForegroundRef.current &&
        pendingSyncRef.current &&
        !syncingRef.current
      ) {
        void runSync(pendingSyncRef.current);
      }
    };
    document.addEventListener("visibilitychange", resume);
    return () => document.removeEventListener("visibilitychange", resume);
  }, [runSync]);

  const deleteSource = async (sourceKey: string) => {
    if (syncingRef.current) return;
    pendingSyncRef.current = null;
    setError(null);
    try {
      await purgeCatalogSource(sourceKey);
      await refreshData();
    } catch (err: any) {
      setError(err?.message || `Erreur lors de la suppression de ${sourceKey}`);
    }
  };

  const deleteCountry = async (country: string) => {
    if (syncingRef.current) return;
    pendingSyncRef.current = null;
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
