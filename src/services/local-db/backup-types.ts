export type BackupInterval = "6h" | "24h" | "7d" | "manual";

export type BackupDestination = "share" | "local_folder" | "endpoint";

export interface BackupSettings {
  enabled: boolean;
  interval: BackupInterval;
  destination: BackupDestination;
  endpointUrl?: string;
  endpointToken?: string;
  backupFolderUri?: string;
  backupFolderName?: string;
  lastBackupTimestamp?: number;
  lastBackupStatus?: "success" | "error";
  lastErrorMessage?: string;
}

export const DEFAULT_BACKUP_SETTINGS: BackupSettings = {
  enabled: true,
  interval: "24h",
  destination: "local_folder",
  backupFolderName: "Documents/NutriScan",
};

export const INTERVAL_HOURS: Record<BackupInterval, number> = {
  "6h": 6,
  "24h": 24,
  "7d": 168,
  "manual": 0,
};
