import React, { useEffect, useState } from "react";
import { CATALOG_SOURCE_LABELS, searchLocalFoodCatalog, type LocalCatalogRecord } from "@/services/local-db/foodCatalogDb";

interface Props {
  query: string;
  onPick: (record: LocalCatalogRecord) => void;
  /** Sources à masquer (ex. compléments par portion dans un repas au poids). */
  excludeSources?: string[];
}

/** Suggestions instantanées issues des bases officielles téléchargées sur l'appareil. */
const CatalogSuggestions: React.FC<Props> = ({ query, onPick, excludeSources = [] }) => {
  const [hits, setHits] = useState<LocalCatalogRecord[]>([]);
  const excluded = excludeSources.join(",");

  useEffect(() => {
    if (query.trim().length < 2) { setHits([]); return; }
    let cancelled = false;
    const timer = setTimeout(async () => {
      const rows = await searchLocalFoodCatalog(query, 12);
      if (!cancelled) setHits(rows.filter((r) => !excluded.split(",").includes(r.source)).slice(0, 8));
    }, 200);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [query, excluded]);

  if (!hits.length) return null;
  return (
    <div className="space-y-1">
      <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Bases officielles hors-ligne</p>
      <ul className="max-h-56 overflow-y-auto rounded-xl border border-border bg-card divide-y divide-border">
        {hits.map((r) => (
          <li key={r.id}>
            <button type="button" onClick={() => onPick(r)} className="w-full flex items-center gap-2 px-3 py-2 text-left hover:bg-accent">
              <span className="flex-1 min-w-0 text-xs truncate">{r.name}</span>
              {r.per100.calories != null && r.source !== "dsld" && (
                <span className="text-[10px] text-muted-foreground flex-shrink-0">{Math.round(r.per100.calories)} kcal/100g</span>
              )}
              <span className="text-[9px] font-semibold px-1.5 py-0.5 rounded bg-accent text-primary flex-shrink-0">
                {CATALOG_SOURCE_LABELS[r.source] ?? r.source.toUpperCase()}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
};

export default CatalogSuggestions;
