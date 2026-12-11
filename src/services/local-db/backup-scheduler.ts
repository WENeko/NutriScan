import { App } from "@capacitor/app";
import { Preferences } from "@capacitor/preferences";
import {
  BackupSettings,
  DEFAULT_BACKUP_SETTINGS,
  INTERVAL_HOURS,
} from "./backup-types";

const PREF_KEY = "nutriscan_backup_settings";
let isBackingUp = false;
let isListenerRegistered = false;

export async function loadBackupSettings(): Promise<BackupSettings> {
  try {
    const rawLocal = localStorage.getItem(PREF_KEY);
    if (rawLocal) {
      return { ...DEFAULT_BACKUP_SETTINGS, ...JSON.parse(rawLocal) };
    }
  } catch {}

  try {
    const { value } = await Preferences.get({ key: PREF_KEY });
    if (value) {
      const parsed = JSON.parse(value);
      try { localStorage.setItem(PREF_KEY, value); } catch {}
      return { ...DEFAULT_BACKUP_SETTINGS, ...parsed };
    }
  } catch {}

  return DEFAULT_BACKUP_SETTINGS;
}

export async function saveBackupSettings(settings: BackupSettings): Promise<void> {
  const json = JSON.stringify(settings);
  try {
    localStorage.setItem(PREF_KEY, json);
  } catch {}
  try {
    await Preferences.set({
      key: PREF_KEY,
      value: json,
    });
  } catch {}
}


/**
 * Détermine si le délai d'intervalle est écoulé pour déclencher la sauvegarde.
 */
export function isBackupDue(settings: BackupSettings, now: number = Date.now()): boolean {
  if (!settings.enabled || settings.interval === "manual") return false;
  const hours = INTERVAL_HOURS[settings.interval];
  if (!hours || hours <= 0) return false;

  const intervalMs = hours * 60 * 60 * 1000;
  const last = settings.lastBackupTimestamp ?? 0;
  return now - last >= intervalMs;
}

/**
 * Enregistre l'écouteur opportuniste au démarrage et à la reprise de l'application.
 */
export function initOpportunisticBackup(
  performBackupCallback: () => Promise<void>
): void {
  if (isListenerRegistered) return;
  isListenerRegistered = true;

  const checkAndRun = async () => {
    if (isBackingUp) return;
    const settings = await loadBackupSettings();
    if (!isBackupDue(settings)) return;

    isBackingUp = true;
    try {
      await performBackupCallback();
      settings.lastBackupTimestamp = Date.now();
      settings.lastBackupStatus = "success";
      settings.lastErrorMessage = undefined;
      await saveBackupSettings(settings);
    } catch (err: any) {
      settings.lastBackupStatus = "error";
      settings.lastErrorMessage = err?.message ?? "Erreur inconnue";
      await saveBackupSettings(settings);
    } finally {
      isBackingUp = false;
    }
  };

  // Exécution opportuniste immédiate au lancement
  void checkAndRun();

  // Exécution au retour au premier plan
  App.addListener("appStateChange", (state) => {
    if (state.isActive) {
      void checkAndRun();
    }
  });
}
