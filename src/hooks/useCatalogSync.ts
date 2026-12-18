import { useState, useEffect } from "react";
import { queryLocalRows } from "@/services/local-db/sqlite-client";
import { syncCatalogSources } from "@/services/catalog/catalogIngestService";

export function useCatalogSync() {
  const [catalogCount, setCatalogCount] = useState<number | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState<{ source: string; current: number; total: number } | null>(null);

  const checkCount = async () => {
    try {
      const rows = await queryLocalRows<{ count: number }>(
        "SELECT COUNT(*) as count FROM food_reference_catalog"
      );
      setCatalogCount(rows[0]?.count ?? 0);
    } catch {
      setCatalogCount(0);
    }
  };

  const startSync = async () => {
    if (syncing) return;
    setSyncing(true);
    setError(null);
    try {
      await syncCatalogSources(["ciqual", "fsvo"], (source, current, total) => {
        setProgress({ source, current, total });
      });
      await checkCount();
    } catch (err: any) {
      setError(err?.message || "Erreur de synchronisation du catalogue");
    } finally {
      setSyncing(false);
      setProgress(null);
    }
  };

  useEffect(() => {
    void checkCount();
  }, []);

  return { catalogCount, syncing, error, progress, startSync };
}
