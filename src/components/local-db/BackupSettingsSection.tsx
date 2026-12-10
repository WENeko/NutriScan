import React, { useState, useEffect } from "react";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "@/hooks/use-toast";
import {
  exportDatabaseWithShare,
  restoreDatabaseFromBase64,
  chooseBackupFolder,
  writeBackupToFolder,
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
  Folder,
  RotateCcw,
  ChevronRight,
  Save,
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

  const handleChooseFolder = async () => {
    try {
      const res = await chooseBackupFolder();
      const updated: BackupSettings = {
        ...settings,
        destination: "local_folder",
        backupFolderUri: res.uri,
        backupFolderName: res.folderName,
      };
      setSettings(updated);
      await saveBackupSettings(updated);
      toast({
        title: "Dossier sélectionné",
        description: `Sauvegardes vers « ${res.folderName} »`,
      });
    } catch (err: any) {
      if (!err?.message?.includes("annulée")) {
        toast({
          variant: "destructive",
          title: "Erreur de sélection",
          description: err?.message,
        });
      }
    }
  };

  const handleResetDefaultFolder = async () => {
    const updated: BackupSettings = {
      ...settings,
      destination: "local_folder",
      backupFolderUri: undefined,
      backupFolderName: "Documents/NutriScan",
    };
    setSettings(updated);
    await saveBackupSettings(updated);
    toast({
      title: "Dossier par défaut restauré",
      description: "Documents/NutriScan",
    });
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
    try {
      if (settings.destination === "local_folder") {
        const res = await writeBackupToFolder(settings.backupFolderUri);
        if (res.success) {
          const updated: BackupSettings = {
            ...settings,
            lastBackupTimestamp: Date.now(),
            lastBackupStatus: "success",
            lastErrorMessage: undefined,
          };
          setSettings(updated);
          await saveBackupSettings(updated);
          toast({
            title: "Sauvegarde réussie",
            description: `Enregistrée dans ${settings.backupFolderName ?? "Documents/NutriScan"}`,
          });
        } else {
          toast({
            variant: "destructive",
            title: "Échec de sauvegarde",
            description: res.error,
          });
        }
      } else {
        const res = await exportDatabaseWithShare();
        if (res.success) {
          const updated: BackupSettings = {
            ...settings,
            lastBackupTimestamp: Date.now(),
            lastBackupStatus: "success",
            lastErrorMessage: undefined,
          };
          setSettings(updated);
          await saveBackupSettings(updated);
          toast({ title: "Sauvegarde exportée avec succès" });
        } else {
          toast({
            variant: "destructive",
            title: "Échec de l'export",
            description: res.error,
          });
        }
      }
    } finally {
      setIsExporting(false);
    }
  };

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const confirmed = window.confirm(
      "Attention : Restaurer ce fichier écrasera la base de données locale active. L'application rechargera automatiquement. Continuer ?"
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
          const dataUrl = reader.result as string;
          const base64Data = dataUrl.split(",")[1];
          if (!base64Data) {
            throw new Error("Impossible d'extraire les données Base64.");
          }

          const res = await restoreDatabaseFromBase64(base64Data);
          if (res.success) {
            toast({
              title: "Base restaurée avec succès",
              description: "Redémarrage de l'application...",
            });
            setTimeout(() => {
              window.location.reload();
            }, 1000);
          } else {
            setIsRestoring(false);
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
        {/* Actions manuelles : Sauvegarder maintenant et Restauration */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <div className="flex items-center justify-between p-3 rounded-lg bg-muted/40 border border-border/50">
            <div className="pr-2">
              <div className="font-medium text-foreground">Sauvegarder (.sqlite)</div>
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
              ) : settings.destination === "share" ? (
                <Share2 className="h-3.5 w-3.5" />
              ) : (
                <Save className="h-3.5 w-3.5" />
              )}
              {settings.destination === "share" ? "Partager" : "Enregistrer"}
            </Button>
          </div>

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

        {/* Configuration du dossier de sauvegarde (Style openGym) */}
        <div className="space-y-1.5 pt-1 border-t border-border/40">
          <button
            type="button"
            onClick={handleChooseFolder}
            className="w-full flex items-center justify-between p-2.5 rounded-lg hover:bg-muted/40 transition-colors text-left border border-border/30"
          >
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-md bg-primary/10 text-primary">
                <Folder className="h-4 w-4" />
              </div>
              <div>
                <div className="font-medium text-foreground text-xs">Dossier des sauvegardes</div>
                <div className="text-muted-foreground text-[11px]">
                  {settings.backupFolderName || "Documents/NutriScan"}
                </div>
              </div>
            </div>
            <ChevronRight className="h-4 w-4 text-muted-foreground" />
          </button>

          <button
            type="button"
            onClick={handleResetDefaultFolder}
            className="w-full flex items-center justify-between p-2.5 rounded-lg hover:bg-muted/40 transition-colors text-left border border-border/30"
          >
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-md bg-muted text-muted-foreground">
                <RotateCcw className="h-4 w-4" />
              </div>
              <div>
                <div className="font-medium text-foreground text-xs">Utiliser le dossier par défaut</div>
                <div className="text-muted-foreground text-[11px]">Documents/NutriScan</div>
              </div>
            </div>
            <ChevronRight className="h-4 w-4 text-muted-foreground" />
          </button>
        </div>

        {/* Destination générale */}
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
                <SelectItem value="local_folder">Dossier de l'appareil</SelectItem>
                <SelectItem value="share">Partage système (Drive, NAS...)</SelectItem>
                <SelectItem value="endpoint">Serveur personnel (HTTP/POST)</SelectItem>
              </SelectContent>
            </Select>
          </div>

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

        {/* Périodicité */}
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

        {/* État */}
        {settings.lastBackupStatus === "success" && (
          <div className="flex items-center gap-1.5 text-primary text-[11px] pt-1">
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
            <span>Dernière sauvegarde validée avec succès.</span>
          </div>
        )}
        {settings.lastBackupStatus === "error" && (
          <div className="flex items-center gap-1.5 text-destructive text-[11px] pt-1">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
            <span>Échec de la dernière sauvegarde : {settings.lastErrorMessage}</span>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
