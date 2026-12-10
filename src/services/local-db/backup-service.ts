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
    if (!Capacitor.isNativePlatform()) {
      return { success: false, error: "L'export natif nécessite l'application mobile." };
    }

    const nativeResult = await (registerPlugin<any>("CapacitorSQLite")).exportDatabase({
      database: DB_FILENAME,
    });

    await Share.share({
      title: "Sauvegarde NutriScan",
      text: `Sauvegarde complète de votre base NutriScan du ${new Date().toLocaleDateString("fr-FR")}`,
      url: `file://${nativeResult.path}`,
      dialogTitle: "Exporter la sauvegarde SQLite",
    });

    return { success: true, filePath: nativeResult.path };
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

export async function chooseBackupFolder(): Promise<{ uri: string; folderName: string }> {
  if (!Capacitor.isNativePlatform()) {
    throw new Error("La sélection de dossier nécessite l'application mobile.");
  }
  return await registerPlugin<any>("CapacitorSQLite").chooseBackupFolder();
}

export async function writeBackupToFolder(treeUri?: string): Promise<BackupResult> {
  try {
    if (!Capacitor.isNativePlatform()) {
      return { success: false, error: "La sauvegarde nécessite l'application mobile." };
    }
    const res = await registerPlugin<any>("CapacitorSQLite").writeBackupToFolder({
      database: DB_FILENAME,
      treeUri: treeUri ?? null,
    });
    return { success: true, filePath: res.path };
  } catch (err: any) {
    return { success: false, error: err?.message ?? "Erreur d'écriture dans le dossier." };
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
  } else if (settings.destination === "local_folder") {
    const res = await writeBackupToFolder(settings.backupFolderUri);
    if (!res.success) throw new Error(res.error);
  } else {
    const stat = await Filesystem.stat({
      path: DB_FILENAME,
      directory: Directory.Data,
    }).catch(() => null);

    if (!stat) throw new Error("Fichier de base de données introuvable.");
  }
}

import { registerPlugin } from "@capacitor/core";

export async function restoreDatabaseFromBase64(base64Data: string): Promise<BackupResult> {
  try {
    if (!Capacitor.isNativePlatform()) {
      return { success: false, error: "La restauration nécessite l'application mobile." };
    }
    await registerPlugin<any>("CapacitorSQLite").restoreDatabase({
      database: DB_FILENAME,
      data: base64Data,
    });
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message ?? "Erreur lors de la restauration." };
  }
}
