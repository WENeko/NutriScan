import React, { useEffect, useMemo, useState } from "react";
import { Check, Database, RefreshCw, Download, CheckCircle2, AlertCircle, Trash2, Globe, HardDrive } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { useCatalogSync } from "@/hooks/useCatalogSync";
import type { CatalogCountrySummary } from "@/services/catalog/catalogIngestService";

interface CatalogSourceDef {
  key: string;
  name: string;
  region: string;
  description: string;
  isSupplement?: boolean;
}

const EMPTY_COUNTRIES: CatalogCountrySummary[] = [];

const SOURCES: CatalogSourceDef[] = [
  { key: "ciqual", name: "ANSES CIQUAL", region: "France", description: "Table officielle française de composition des aliments" },
  { key: "fsvo", name: "FSVO / OSAV", region: "Suisse", description: "Base suisse des valeurs nutritives" },
  { key: "usda", name: "USDA FoodData", region: "États-Unis", description: "Fiches de référence Foundation & SR Legacy" },
  { key: "tfda", name: "TFDA", region: "Taïwan", description: "Base nutritionnelle officielle de Taïwan" },
  { key: "off", name: "Open Food Facts", region: "Multi-pays", description: "Aliments vérifiés avec sélection par pays" },
  { key: "dsld", name: "NIH DSLD", region: "États-Unis", description: "Compléments alimentaires (~214k étiquettes)", isSupplement: true },
];

function formatMegaBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return "0 Mo";
  const mb = bytes / (1024 * 1024);
  return mb < 0.1 ? "< 0,1 Mo" : `${mb.toFixed(1).replace(".", ",")} Mo`;
}

function countryLabel(country: CatalogCountrySummary): string {
  const localizedName =
    typeof Intl.DisplayNames === "function"
      ? new Intl.DisplayNames(["fr"], { type: "region" }).of(country.code)
      : undefined;
  return localizedName && localizedName !== country.code ? localizedName : country.name;
}

export const CatalogSyncCard: React.FC = () => {
  const {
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
  } = useCatalogSync();

  const availableCountries = manifest?.sources?.off?.countries || EMPTY_COUNTRIES;
  const [selectedOffCountries, setSelectedOffCountries] = useState<string[]>(["FR"]);
  const sortedCountries = useMemo(
    () => [...availableCountries].sort((a, b) => countryLabel(a).localeCompare(countryLabel(b), "fr")),
    [availableCountries]
  );

  useEffect(() => {
    if (availableCountries.length === 0) return;
    const availableCodes = new Set(availableCountries.map((country) => country.code));
    setSelectedOffCountries((selected) => {
      const retained = selected.filter((code) => availableCodes.has(code));
      return retained.length > 0
        ? retained
        : [availableCodes.has("FR") ? "FR" : availableCountries[0].code];
    });
  }, [availableCountries]);
  const selectedCountry = sortedCountries.find((c) => c.code === selectedOffCountries[0]);

  const toggleOffCountry = (code: string) => {
    setSelectedOffCountries((prev) =>
      prev.includes(code)
        ? prev.length > 1
          ? prev.filter((c) => c !== code)
          : prev
        : [...prev, code]
    );
  };

  return (
    <div className="rounded-xl border border-border/60 bg-card p-4 shadow-sm space-y-4">
      {/* En-tête global avec compte et poids total */}
      <div className="flex items-center justify-between pb-3 border-b border-border/40">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <Database className="h-5 w-5" />
          </div>
          <div>
            <h4 className="text-sm font-semibold text-foreground">Bases nutritionnelles officielles</h4>
            <div className="flex items-center gap-2 text-xs text-muted-foreground mt-0.5">
              <span>{totalCatalogCount.toLocaleString("fr-FR")} fiches actives</span>
              <span>•</span>
              <span className="flex items-center gap-1 font-medium text-foreground">
                <HardDrive className="h-3 w-3 text-muted-foreground" />
                {formatMegaBytes(totalSizeBytes)}
              </span>
            </div>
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

      {/* Liste des catalogues */}
      <div className="divide-y divide-border/30">
        {SOURCES.map((source) => {
          const stats = storageStats[source.key] || { count: 0, sizeBytes: 0 };
          const localCount = stats.count;
          const remoteMeta = manifest?.sources?.[source.key];
          const isSyncingThis = syncingSource === source.key;

          const storedRev = localStorage.getItem(`nutriscan_catalog_rev_${source.key}`);
          const isOff = source.key === "off";

          let hasUpdate = false;
          if (localCount > 0) {
            if (isOff && remoteMeta?.countries?.length) {
              const installedPacks = remoteMeta.countries.filter(
                (c) =>
                  installedCountries.includes(c.code) ||
                  Boolean(localStorage.getItem(`nutriscan_catalog_rev_off_${c.code}`))
              );
              hasUpdate =
                installedPacks.length > 0 &&
                installedPacks.some(
                  (c) =>
                    localStorage.getItem(`nutriscan_catalog_rev_off_${c.code}`) !== c.revision
                );
            } else if (remoteMeta?.revision && storedRev) {
              hasUpdate = storedRev !== remoteMeta.revision;
            }
          }

          return (
            <div
              key={source.key}
              className={hasUpdate ? "my-1.5 rounded-lg border border-amber-500/30 bg-amber-500/10 p-2.5 space-y-2" : "py-2.5 first:pt-0 last:pb-0 space-y-2"}
            >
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
                      <Badge className="text-[10px] px-1.5 py-0 h-4 border-transparent bg-amber-500 text-white">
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
                      <>
                        <span className="flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-medium">
                          <CheckCircle2 className="h-3 w-3" />
                          {localCount.toLocaleString("fr-FR")} aliments
                        </span>
                        <span>•</span>
                        <span className="font-medium text-foreground">{formatMegaBytes(stats.sizeBytes)}</span>
                      </>
                    ) : (
                      <span>Non installé</span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  {/* Bouton de suppression individuelle */}
                  {localCount > 0 && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => void deleteSource(source.key)}
                      disabled={!!syncingSource}
                      className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive"
                      title={`Supprimer ${source.name} de la base locale`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  )}

                  {/* Bouton Télécharger / Mettre à jour */}
                  <Button
                    variant={localCount > 0 && !hasUpdate ? "ghost" : "outline"}
                    size="sm"
                    onClick={() => void syncSingleSource(source.key, isOff ? selectedOffCountries : "FR")}
                    disabled={!!syncingSource || (isOff && (!availableCountries.length || selectedOffCountries.length === 0))}
                    className={`h-7 text-xs px-2.5 gap-1.5 shrink-0 ${hasUpdate ? "border-amber-500 bg-amber-500 text-white hover:bg-amber-600" : ""}`}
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
                    ) : (
                      <>
                        <RefreshCw className="h-3 w-3 text-muted-foreground" />
                        <span>Actualiser</span>
                      </>
                    )}
                  </Button>
                </div>
              </div>

              {/* Sélecteur de pays spécifique pour Open Food Facts */}
              {/* Sélecteur de pays multiple pour Open Food Facts */}
              {isOff && (
                <div className="rounded-md bg-muted/40 p-2 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-medium text-muted-foreground flex items-center gap-1">
                      <Globe className="h-3 w-3" /> Pays cibles pour OFF :
                    </span>
                    <Popover>
                      <PopoverTrigger asChild>
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-6 px-2 text-[11px] font-normal"
                        >
                          {selectedOffCountries.length === 1
                            ? selectedCountry
                              ? `${countryLabel(selectedCountry)} (${selectedOffCountries[0]})`
                              : selectedOffCountries[0]
                            : `${selectedOffCountries.length} pays sélectionnés`}
                        </Button>
                      </PopoverTrigger>
                      <PopoverContent align="end" className="w-72 p-0">
                        <Command>
                          <CommandInput placeholder="Rechercher un pays..." />
                          <CommandList>
                            <CommandEmpty>Aucun pays trouvé.</CommandEmpty>
                            <CommandGroup>
                              {sortedCountries.map((c) => (
                                <CommandItem
                                  key={c.code}
                                  value={`${countryLabel(c)} ${c.name} ${c.code}`}
                                  onSelect={() => toggleOffCountry(c.code)}
                                  className="text-xs"
                                >
                                  <Check className={`mr-2 h-4 w-4 ${selectedOffCountries.includes(c.code) ? "opacity-100" : "opacity-0"}`} />
                                  <span className="min-w-0 flex-1 truncate">{countryLabel(c)} ({c.code})</span>
                                  <span className="ml-2 shrink-0 text-[10px] text-muted-foreground">
                                    {c.count.toLocaleString("fr-FR")} fiches
                                  </span>
                                </CommandItem>
                              ))}
                            </CommandGroup>
                          </CommandList>
                        </Command>
                      </PopoverContent>
                    </Popover>
                  </div>


                  {installedCountries.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1 pt-1">
                      <span className="text-[10px] text-muted-foreground">Installés :</span>
                      {installedCountries.map((code) => (
                        <span
                          key={code}
                          className="inline-flex items-center gap-1 rounded bg-background border border-border px-1.5 py-0.5 text-[10px] font-medium"
                        >
                          {code}
                          <button
                            type="button"
                            onClick={() => void deleteCountry(code)}
                            className="text-muted-foreground hover:text-destructive"
                            title={`Supprimer les fiches de ${code}`}
                          >
                            ×
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Barre de progression */}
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
