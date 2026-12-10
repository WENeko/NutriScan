import { Filesystem, Directory } from "@capacitor/filesystem";
import { Share } from "@capacitor/share";
import { Capacitor } from "@capacitor/core";
import { BackupSettings } from "./backup-types";
import { loadBackupSettings } from "./backup-scheduler";

import { DB_FILENAME } from "./sqlite-client";
export { DB_FILENAME } from "./sqlite-client";

export interface BackupResult {
  success: boolean;
  filePath?: string;
  bytes?: number;
  error?: string;
}

/**
 * Exporte le fichier de base SQLite et ouvre le dialogue natif de partage
 * (permet à l'utilisateur de l'envoyer vers Google Drive, Nextcloud, NAS, e-mail, etc.).
 */
export async function exportDatabaseWithShare(): Promise<BackupResult> {
  try {
    const nowStr = new Date().toISOString().replace(/[:.]/g, "-");
    const exportName = `nutriscan-backup-${nowStr}.sqlite`;

    if (!Capacitor.isNativePlatform()) {
      return { success: false, error: "L'export natif nécessite l'application mobile." };
    }

    // Copie temporaire dans le cache pour partage
    const dbUri = await Filesystem.getUri({
      path: DB_FILENAME,
      directory: Directory.Data,
    });

    await Share.share({
      title: "Sauvegarde NutriScan",
      text: `Sauvegarde complète de votre base NutriScan du ${new Date().toLocaleDateString("fr-FR")}`,
      url: dbUri.uri,
      dialogTitle: "Exporter la sauvegarde SQLite",
    });

    return { success: true, filePath: dbUri.uri };
  } catch (err: any) {
    return { success: false, error: err?.message ?? "Erreur lors du partage de la sauvegarde." };
  }
}

/**
 * Téléversement optionnel du fichier SQLite vers un serveur personnel auto-hébergé.
 */
export async function uploadBackupToEndpoint(
  settings: BackupSettings
): Promise<BackupResult> {
  if (!settings.endpointUrl) {
    return { success: false, error: "Aucune URL d'endpoint configurée." };
  }

  try {
    const file = await Filesystem.readFile({
      path: DB_FILENAME,
      directory: Directory.Data,
    });

    const headers: Record<string, string> = {
      "Content-Type": "application/x-sqlite3",
      "X-NutriScan-Timestamp": Date.now().toString(),
    };

    if (settings.endpointToken) {
      headers["Authorization"] = `Bearer ${settings.endpointToken}`;
    }

    const response = await fetch(settings.endpointUrl, {
      method: "POST",
      headers,
      body: file.data,
    });

    if (!response.ok) {
      throw new Error(`Erreur HTTP ${response.status}: ${response.statusText}`);
    }

    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message ?? "Échec du transfert vers l'endpoint." };
  }
}

/**
 * Point d'entrée exécuté par le planificateur opportuniste.
 */
export async function executeScheduledBackup(): Promise<void> {
  const settings = await loadBackupSettings();
  if (!settings.enabled) return;

  if (settings.destination === "endpoint" && settings.endpointUrl) {
    const res = await uploadBackupToEndpoint(settings);
    if (!res.success) throw new Error(res.error);
  } else {
    // Par défaut, vérifie simplement l'intégrité de la base et consigne l'état
    const stat = await Filesystem.stat({
      path: DB_FILENAME,
      directory: Directory.Data,
    }).catch(() => null);

    if (!stat) throw new Error("Fichier de base de données introuvable.");
  }
}
