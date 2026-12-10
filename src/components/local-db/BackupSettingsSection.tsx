import React, { useState, useEffect } from "react";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "@/hooks/use-toast";
import {
  exportDatabaseWithShare,
  executeScheduledBackup,
} from "@/services/local-db/backup-service";
import {
  BackupSettings,
  BackupInterval,
  DEFAULT_BACKUP_SETTINGS,
} from "@/services/local-db/backup-types";
import { loadBackupSettings, saveBackupSettings } from "@/services/local-db/backup-scheduler";
import { Share2, HardDrive, Clock, CheckCircle2, AlertTriangle, RefreshCw } from "lucide-react";

export function BackupSettingsSection() {
  const [settings, setSettings] = useState<BackupSettings>(DEFAULT_BACKUP_SETTINGS);
  const [isExporting, setIsExporting] = useState(false);

  useEffect(() => {
    void loadBackupSettings().then(setSettings);
  }, []);

  const handleIntervalChange = async (interval: BackupInterval) => {
    const updated = { ...settings, interval, enabled: interval !== "manual" };
    setSettings(updated);
    await saveBackupSettings(updated);
    toast({ title: "Fréquence de sauvegarde mise à jour" });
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
          Exportez directement votre base de données locale ou planifiez une copie automatique.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-4 text-xs">
        {/* Export manuel immédiat */}
        <div className="flex items-center justify-between p-3 rounded-lg bg-muted/40 border border-border/50">
          <div>
            <div className="font-medium text-foreground">Exporter le fichier .sqlite</div>
            <div className="text-muted-foreground text-[11px]">
              Dernier export : {formattedLastDate}
            </div>
          </div>
          <Button
            size="sm"
            onClick={handleExportNow}
            disabled={isExporting}
            className="gap-1.5 shrink-0"
          >
            {isExporting ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <Share2 className="h-3.5 w-3.5" />}
            Partager
          </Button>
        </div>

        {/* Périodicité automatique */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-muted-foreground">
            <Clock className="h-4 w-4" />
            <span>Sauvegarde automatique</span>
          </div>
          <Select
            value={settings.interval}
            onValueChange={(val) => handleIntervalChange(val as BackupInterval)}
          >
            <SelectTrigger className="w-[140px] h-8 text-xs">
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
          <div className="flex items-center gap-1.5 text-primary text-[11px]">
            <CheckCircle2 className="h-3.5 w-3.5" />
            <span>Dernière vérification d'intégrité réussie.</span>
          </div>
        )}
        {settings.lastBackupStatus === "error" && (
          <div className="flex items-center gap-1.5 text-destructive text-[11px]">
            <AlertTriangle className="h-3.5 w-3.5" />
            <span>Erreur lors de la dernière sauvegarde : {settings.lastErrorMessage}</span>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
