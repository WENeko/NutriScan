import React from "react";
import { Database, RefreshCw, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useCatalogSync } from "@/hooks/useCatalogSync";

export const CatalogSyncCard: React.FC = () => {
  const { catalogCount, syncing, error, progress, startSync } = useCatalogSync();

  return (
    <div className="rounded-xl border border-border/60 bg-card p-4 shadow-sm">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <Database className="h-5 w-5" />
          </div>
          <div>
            <h4 className="text-sm font-semibold text-foreground">Bases nutritionnelles officielles</h4>
            <p className="text-xs text-muted-foreground">
              {catalogCount !== null ? `${catalogCount.toLocaleString("fr-FR")} aliments et compléments hors-ligne` : "Vérification..."}
            </p>
          </div>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => void startSync()}
          disabled={syncing}
          className="gap-2 text-xs"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`} />
          {syncing ? "Mise à jour..." : "Actualiser"}
        </Button>
      </div>

      {progress && (
        <div className="mt-3 space-y-1">
          <div className="flex justify-between text-[11px] text-muted-foreground">
            <span>Téléchargement {progress.source.toUpperCase()}</span>
            <span>{Math.round((progress.current / progress.total) * 100)}%</span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
            <div
              className="h-full bg-primary transition-all duration-200"
              style={{ width: `${(progress.current / progress.total) * 100}%` }}
            />
          </div>
        </div>
      )}
      {error && (
        <p className="mt-2 text-xs text-destructive">
          {error}
        </p>
      )}
      
    </div>
  );
};
