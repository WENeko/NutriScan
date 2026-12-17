import { useState, useEffect } from "react";
import { queryLocalRows } from "@/services/local-db/sqlite-client";
import { syncCiqualSource } from "@/services/catalog/catalogIngestService";

export function useCatalogSync() {
  const [catalogCount, setCatalogCount] = useState<number | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [progress, setProgress] = useState<{ source: string; current: number; total: number } | null>(null);

  const checkCount = async () => {
    try {
      const rows = await queryLocalRows<{ count: number }>(
        "SELECT COUNT(*) as count FROM food_reference_catalog_fts"
      );
      setCatalogCount(rows[0]?.count ?? 0);
    } catch {
      setCatalogCount(0);
    }
  };

  const startSync = async () => {
    if (syncing) return;
    setSyncing(true);
    try {
      await syncCiqualSource((source, current, total) => {
        setProgress({ source, current, total });
      });
      await checkCount();
    } finally {
      setSyncing(false);
      setProgress(null);
    }
  };

  useEffect(() => {
    void checkCount().then(() => {
      // Si la base est vierge, déclenche automatiquement la première synchronisation
      if (catalogCount === 0) {
        void startSync();
      }
    });
  }, []);

  return { catalogCount, syncing, progress, startSync };
}
