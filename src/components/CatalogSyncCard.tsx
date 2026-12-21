import React from "react";
import { Database, RefreshCw, Download, CheckCircle2, AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useCatalogSync } from "@/hooks/useCatalogSync";

interface CatalogSourceDef {
  key: string;
  name: string;
  region: string;
  description: string;
  isSupplement?: boolean;
}

const SOURCES: CatalogSourceDef[] = [
  { key: "ciqual", name: "ANSES CIQUAL", region: "France", description: "Table officielle française de composition des aliments" },
  { key: "fsvo", name: "FSVO / OSAV", region: "Suisse", description: "Base suisse des valeurs nutritives" },
  { key: "usda", name: "USDA FoodData", region: "États-Unis", description: "Fiches de référence Foundation & SR Legacy" },
  { key: "tfda", name: "TFDA", region: "Taïwan", description: "Base nutritionnelle officielle de Taïwan" },
  { key: "off", name: "Open Food Facts", region: "Global", description: "Aliments génériques vérifiés" },
  { key: "dsld", name: "NIH DSLD", region: "États-Unis", description: "Compléments alimentaires (~214k étiquettes)", isSupplement: true },
];

export const CatalogSyncCard: React.FC = () => {
  const {
    manifest,
    localCounts,
    totalCatalogCount,
    syncingSource,
    progress,
    error,
    syncSingleSource,
    refreshData,
  } = useCatalogSync();

  return (
    <div className="rounded-xl border border-border/60 bg-card p-4 shadow-sm space-y-4">
      {/* En-tête global */}
      <div className="flex items-center justify-between pb-3 border-b border-border/40">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <Database className="h-5 w-5" />
          </div>
          <div>
            <h4 className="text-sm font-semibold text-foreground">Bases nutritionnelles officielles</h4>
            <p className="text-xs text-muted-foreground">
              {totalCatalogCount.toLocaleString("fr-FR")} fiches actives en local
            </p>
          </div>
        </div>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => void refreshData()}
          disabled={!!syncingSource}
          className="h-8 w-8 p-0"
          title="Vérifier les révisions distantes"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${syncingSource ? "animate-spin" : ""}`} />
        </Button>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-lg bg-destructive/10 p-2 text-xs text-destructive">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Liste des catalogues, ligne par ligne */}
      <div className="divide-y divide-border/30">
        {SOURCES.map((source) => {
          const localCount = localCounts[source.key] ?? 0;
          const remoteMeta = manifest?.sources?.[source.key];
          const isSyncingThis = syncingSource === source.key;

          const storedRev = localStorage.getItem(`nutriscan_catalog_rev_${source.key}`);
          const storedDate = localStorage.getItem(`nutriscan_catalog_date_${source.key}`);

          const remoteDateRaw = remoteMeta?.checkedAt || manifest?.generatedAt;
          const pubDate = remoteDateRaw
            ? new Date(remoteDateRaw).toLocaleDateString("fr-FR", {
                day: "numeric",
                month: "short",
                year: "numeric",
              })
            : null;

          const hasUpdate =
            localCount > 0 &&
            remoteMeta?.revision &&
            storedRev &&
            storedRev !== remoteMeta.revision;

          return (
            <div key={source.key} className={hasUpdate ? "my-1.5 rounded-lg border border-amber-500/30 bg-amber-500/10 p-2.5 space-y-1.5" : "py-2.5 first:pt-0 last:pb-0 space-y-1.5"}>
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="text-xs font-semibold text-foreground truncate">
                      {source.name}
                    </span>
                    <Badge variant="outline" className="text-[10px] px-1.5 py-0 h-4">
                      {source.region}
                    </Badge>
                    {hasUpdate && (
                      <Badge className="text-[10px] px-1.5 py-0 h-4 border-transparent bg-amber-500 text-white hover:bg-amber-500">
                        Mise à jour disponible
                      </Badge>
                    )}
                    {source.isSupplement && (
                      <Badge variant="secondary" className="text-[10px] px-1.5 py-0 h-4">
                        Optionnel
                      </Badge>
                    )}
                  </div>

                  <div className="flex items-center gap-2 text-[11px] text-muted-foreground mt-0.5">
                    {localCount > 0 ? (
                      <span className="flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-medium">
                        <CheckCircle2 className="h-3 w-3" />
                        {localCount.toLocaleString("fr-FR")} aliments
                      </span>
                    ) : (
                      <span>Non installé</span>
                    )}

                    {pubDate && (
                      <>
                        <span>•</span>
                        <span>Édition du {pubDate}</span>
                      </>
                    )}

                  </div>
                </div>

                <Button
                  variant={localCount > 0 && !hasUpdate ? "ghost" : "outline"}
                  size="sm"
                  onClick={() => void syncSingleSource(source.key)}
                  disabled={!!syncingSource}
                  className={`h-7 text-xs px-2.5 gap-1.5 shrink-0 ${hasUpdate ? "border-amber-500 bg-amber-500 text-white hover:bg-amber-600 hover:text-white" : ""}`}
                >
                  {isSyncingThis ? (
                    <>
                      <RefreshCw className="h-3 w-3 animate-spin" />
                      <span>Chargement</span>
                    </>
                  ) : localCount === 0 ? (
                    <>
                      <Download className="h-3 w-3" />
                      <span>Télécharger</span>
                    </>
                  ) : hasUpdate ? (
                    <>
                      <RefreshCw className="h-3 w-3" />
                      <span>Mettre à jour</span>
                    </>
                  ) : (
                    <>
                      <RefreshCw className="h-3 w-3 text-muted-foreground" />
                      <span>Réinstaller</span>
                    </>
                  )}
                </Button>
              </div>

              {/* Barre de progression pour la source active */}
              {isSyncingThis && progress && (
                <div className="space-y-1 pt-1">
                  <div className="flex justify-between text-[10px] text-muted-foreground">
                    <span>Installation des fiches...</span>
                    <span>
                      {progress.current.toLocaleString("fr-FR")} / {progress.total.toLocaleString("fr-FR")} (
                      {Math.round((progress.current / progress.total) * 100)}%)
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                    <div
                      className="h-full bg-primary transition-all duration-200"
                      style={{ width: `${Math.min(100, (progress.current / progress.total) * 100)}%` }}
                    />
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
