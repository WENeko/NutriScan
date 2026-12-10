import React, { useState, useEffect } from "react";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "@/hooks/use-toast";
import {
  exportDatabaseWithShare,
  restoreDatabaseFromBase64,
} from "@/services/local-db/backup-service";
import {
  BackupSettings,
  BackupInterval,
  BackupDestination,
  DEFAULT_BACKUP_SETTINGS,
} from "@/services/local-db/backup-types";
import { loadBackupSettings, saveBackupSettings } from "@/services/local-db/backup-scheduler";
import {
  Share2,
  HardDrive,
  Clock,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Upload,
  Server,
} from "lucide-react";

export function BackupSettingsSection() {
  const [settings, setSettings] = useState<BackupSettings>(DEFAULT_BACKUP_SETTINGS);
  const [isExporting, setIsExporting] = useState(false);
  const [isRestoring, setIsRestoring] = useState(false);

  useEffect(() => {
    void loadBackupSettings().then(setSettings);
  }, []);

  const handleIntervalChange = async (interval: BackupInterval) => {
    const updated = { ...settings, interval, enabled: interval !== "manual" };
    setSettings(updated);
    await saveBackupSettings(updated);
    toast({ title: "Fréquence de sauvegarde mise à jour" });
  };

  const handleDestinationChange = async (destination: BackupDestination) => {
    const updated = { ...settings, destination };
    setSettings(updated);
    await saveBackupSettings(updated);
    toast({ title: "Destination de sauvegarde mise à jour" });
  };

  const handleEndpointUrlChange = async (url: string) => {
    const updated = { ...settings, endpointUrl: url };
    setSettings(updated);
    await saveBackupSettings(updated);
  };

  const handleEndpointTokenChange = async (token: string) => {
    const updated = { ...settings, endpointToken: token };
    setSettings(updated);
    await saveBackupSettings(updated);
  };

  const handleExportNow = async () => {
    setIsExporting(true);
    const result = await exportDatabaseWithShare();
    setIsExporting(false);

    if (result.success) {
      toast({ title: "Fichier SQLite partagé avec succès" });
      const updated = {
        ...settings,
        lastBackupTimestamp: Date.now(),
        lastBackupStatus: "success" as const,
        lastErrorMessage: undefined,
      };
      setSettings(updated);
      await saveBackupSettings(updated);
    } else {
      toast({
        variant: "destructive",
        title: "Échec de l'export",
        description: result.error,
      });
    }
  };

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const confirmed = window.confirm(
      "Attention : restaurer cette base écrasera vos données locales actuelles. Un contrôle d'intégrité sera effectué avant validation. Continuer ?"
    );
    if (!confirmed) {
      e.target.value = "";
      return;
    }

    setIsRestoring(true);
    try {
      const reader = new FileReader();
      reader.onload = async () => {
        try {
          const resultStr = reader.result as string;
          const base64 = resultStr.includes(",") ? resultStr.split(",")[1] : resultStr;
          const res = await restoreDatabaseFromBase64(base64);

          setIsRestoring(false);
          if (res.success) {
            toast({
              title: "Base SQLite restaurée avec succès",
              description: "Rechargement de l'application...",
            });
            setTimeout(() => {
              window.location.reload();
            }, 1000);
          } else {
            toast({
              variant: "destructive",
              title: "Échec de la restauration",
              description: res.error,
            });
          }
        } catch (innerErr: any) {
          setIsRestoring(false);
          toast({
            variant: "destructive",
            title: "Erreur lors du traitement",
            description: innerErr?.message ?? "Fichier illisible",
          });
        }
      };
      reader.onerror = () => {
        setIsRestoring(false);
        toast({
          variant: "destructive",
          title: "Erreur de lecture",
          description: "Impossible de lire le fichier sélectionné.",
        });
      };
      reader.readAsDataURL(file);
    } catch (err: any) {
      setIsRestoring(false);
      toast({
        variant: "destructive",
        title: "Erreur inattendue",
        description: err?.message,
      });
    } finally {
      e.target.value = "";
    }
  };

  const formattedLastDate = settings.lastBackupTimestamp
    ? new Date(settings.lastBackupTimestamp).toLocaleString("fr-FR")
    : "Aucune sauvegarde effectuée";

  return (
    <Card className="border-border/60">
      <CardHeader className="pb-3">
        <div className="flex items-center gap-2">
          <HardDrive className="h-5 w-5 text-primary" />
          <CardTitle className="text-base">Sauvegarde de la base SQLite</CardTitle>
        </div>
        <CardDescription className="text-xs">
          Exportez votre base locale, restaurez une copie ou planifiez des sauvegardes automatiques.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-4 text-xs">
        {/* Actions manuelles : Export et Restauration */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {/* Exporter / Partager */}
          <div className="flex items-center justify-between p-3 rounded-lg bg-muted/40 border border-border/50">
            <div className="pr-2">
              <div className="font-medium text-foreground">Exporter (.sqlite)</div>
              <div className="text-muted-foreground text-[11px] truncate">
                {formattedLastDate}
              </div>
            </div>
            <Button
              size="sm"
              onClick={handleExportNow}
              disabled={isExporting || isRestoring}
              className="gap-1.5 shrink-0"
            >
              {isExporting ? (
                <RefreshCw className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Share2 className="h-3.5 w-3.5" />
              )}
              Partager
            </Button>
          </div>

          {/* Restaurer une base */}
          <div className="flex items-center justify-between p-3 rounded-lg bg-muted/40 border border-border/50">
            <div className="pr-2">
              <div className="font-medium text-foreground">Restaurer (.sqlite)</div>
              <div className="text-muted-foreground text-[11px]">
                Contrôle d'intégrité auto
              </div>
            </div>
            <label className="cursor-pointer shrink-0">
              <input
                type="file"
                accept=".sqlite,.db"
                className="hidden"
                onChange={handleFileSelect}
                disabled={isRestoring || isExporting}
              />
              <Button
                size="sm"
                variant="outline"
                asChild
                disabled={isRestoring || isExporting}
                className="gap-1.5 pointer-events-none"
              >
                <span>
                  {isRestoring ? (
                    <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Upload className="h-3.5 w-3.5" />
                  )}
                  Restaurer
                </span>
              </Button>
            </label>
          </div>
        </div>

        {/* Destination de sauvegarde */}
        <div className="space-y-2 pt-1 border-t border-border/40">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-muted-foreground">
              <Server className="h-4 w-4" />
              <span>Destination</span>
            </div>
            <Select
              value={settings.destination}
              onValueChange={(val) => handleDestinationChange(val as BackupDestination)}
            >
              <SelectTrigger className="w-[180px] h-8 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="share">Partage système (Drive, NAS...)</SelectItem>
                <SelectItem value="endpoint">Serveur personnel (HTTP/POST)</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {/* Configuration du serveur personnalisé si sélectionné */}
          {settings.destination === "endpoint" && (
            <div className="space-y-2 p-3 rounded-lg bg-muted/30 border border-border/40 text-xs">
              <div>
                <label className="text-[11px] font-medium text-muted-foreground">
                  URL du serveur (reçoit le binaire SQLite en POST)
                </label>
                <Input
                  placeholder="https://mon-nas.local/api/backup"
                  value={settings.endpointUrl ?? ""}
                  onChange={(e) => handleEndpointUrlChange(e.target.value)}
                  className="h-8 text-xs mt-1"
                />
              </div>
              <div>
                <label className="text-[11px] font-medium text-muted-foreground">
                  Jeton Bearer optionnel (en-tête Authorization)
                </label>
                <Input
                  type="password"
                  placeholder="Bearer token secret..."
                  value={settings.endpointToken ?? ""}
                  onChange={(e) => handleEndpointTokenChange(e.target.value)}
                  className="h-8 text-xs mt-1"
                />
              </div>
            </div>
          )}
        </div>

        {/* Périodicité de déclenchement opportuniste */}
        <div className="flex items-center justify-between pt-1 border-t border-border/40">
          <div className="flex items-center gap-2 text-muted-foreground">
            <Clock className="h-4 w-4" />
            <span>Sauvegarde automatique</span>
          </div>
          <Select
            value={settings.interval}
            onValueChange={(val) => handleIntervalChange(val as BackupInterval)}
          >
            <SelectTrigger className="w-[180px] h-8 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="manual">Manuel uniquement</SelectItem>
              <SelectItem value="6h">Toutes les 6 heures</SelectItem>
              <SelectItem value="24h">Tous les jours (24 h)</SelectItem>
              <SelectItem value="7d">Toutes les semaines</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {/* État de la dernière tâche */}
        {settings.lastBackupStatus === "success" && (
          <div className="flex items-center gap-1.5 text-primary text-[11px] pt-1">
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
            <span>Dernière sauvegarde validée avec succès.</span>
          </div>
        )}
        {settings.lastBackupStatus === "error" && (
          <div className="flex items-center gap-1.5 text-destructive text-[11px] pt-1">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
            <span>Erreur lors de la dernière sauvegarde : {settings.lastErrorMessage}</span>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
