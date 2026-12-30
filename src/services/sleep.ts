import { Capacitor } from "@capacitor/core";
import { Preferences } from "@capacitor/preferences";
import { localDb } from "./local-db/sqlite-client";
import type { SleepNight } from "@/utils/sleep";

export const SLEEP_CHANGED = "nutriscan:sleep-changed";
const webKey = (userId: string) => `sleep_logs:${userId}`;
const isAndroid = () => Capacitor.getPlatform() === "android";

/** SQLite on Android, this browser's own storage elsewhere; nothing leaves the device. */
export async function loadSleepNights(userId: string): Promise<SleepNight[]> {
  if (isAndroid()) return localDb.query<SleepNight>(
    "SELECT date, duration_minutes, deep_sleep_minutes, rem_sleep_minutes, source FROM local_sleep_logs WHERE user_id = ? ORDER BY date", [userId]);
  const { value } = await Preferences.get({ key: webKey(userId) });
  return value ? JSON.parse(value) : [];
}

/** One row per user and waking date, so repeated imports update nights instead of duplicating them. */
export async function saveSleepNights(userId: string, nights: SleepNight[]): Promise<void> {
  if (!nights.length) return;
  if (isAndroid()) {
    await localDb.batch(nights.map((n) => ({
      statement: "INSERT OR REPLACE INTO local_sleep_logs (id, user_id, date, duration_minutes, deep_sleep_minutes, rem_sleep_minutes, source) VALUES (?, ?, ?, ?, ?, ?, ?)",
      values: [`${userId}:${n.date}`, userId, n.date, n.duration_minutes, n.deep_sleep_minutes, n.rem_sleep_minutes, n.source],
    })));
  } else {
    const byDate = new Map([...(await loadSleepNights(userId)), ...nights].map((n) => [n.date, n]));
    await Preferences.set({ key: webKey(userId), value: JSON.stringify([...byDate.values()].sort((a, z) => a.date.localeCompare(z.date))) });
  }
  window.dispatchEvent(new Event(SLEEP_CHANGED));
}
