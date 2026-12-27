import { Capacitor } from "@capacitor/core";
import { Preferences } from "@capacitor/preferences";
import { cloudRepository } from "./local-db/cloud-repository";
import { localDb } from "./local-db/sqlite-client";
import { FEEDBACK_TAGS, hasFeedbackContent, isGauge, type FeedbackTag, type Gauge, type MealFeedback } from "@/utils/biofeedback";

export const FEEDBACK_CHANGED = "nutriscan:meal-feedback-changed";
export const FEEDBACK_REQUESTED = "nutriscan:meal-feedback-requested";
const webKey = (userId: string) => `meal_feedback:${userId}`;
const isAndroid = () => Capacitor.getPlatform() === "android";
const gauge = (value: unknown) => (isGauge(value) ? value : null);

function fromRow(row: Record<string, any>): MealFeedback {
  let tags: unknown = row.tags;
  if (typeof tags === "string") { try { tags = JSON.parse(tags); } catch { tags = []; } }
  return {
    meal_id: String(row.meal_id),
    energy: gauge(row.energy), digestive_comfort: gauge(row.digestive_comfort), satiety: gauge(row.satiety),
    tags: Array.isArray(tags) ? tags.filter((t): t is FeedbackTag => FEEDBACK_TAGS.some((known) => known.value === t)) : [],
    workout_close: !!row.workout_close, poor_sleep: !!row.poor_sleep, caffeine: !!row.caffeine,
    recorded_at: String(row.recorded_at),
  };
}

/** SQLite on Android, this browser's own storage elsewhere; nothing leaves the device. */
export async function loadMealFeedback(userId: string): Promise<MealFeedback[]> {
  if (isAndroid()) return (await localDb.query("SELECT * FROM local_meal_feedback WHERE user_id = ?", [userId])).map(fromRow);
  const { value } = await Preferences.get({ key: webKey(userId) });
  return value ? (JSON.parse(value) as Record<string, any>[]).map(fromRow) : [];
}

const changed = () => window.dispatchEvent(new Event(FEEDBACK_CHANGED));

export async function saveMealFeedback(userId: string, feedback: MealFeedback): Promise<void> {
  if (!hasFeedbackContent(feedback)) throw new Error("Notez au moins une jauge ou un symptôme.");
  for (const key of ["energy", "digestive_comfort", "satiety"] as Gauge[]) {
    if (feedback[key] !== null && !isGauge(feedback[key])) throw new Error("Les notes vont de 1 à 5.");
  }
  const f = feedback;
  if (isAndroid()) {
    await localDb.run(
      `INSERT OR REPLACE INTO local_meal_feedback (meal_id, user_id, energy, digestive_comfort, satiety, tags, workout_close, poor_sleep, caffeine, recorded_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [f.meal_id, userId, f.energy, f.digestive_comfort, f.satiety, JSON.stringify(f.tags), f.workout_close ? 1 : 0, f.poor_sleep ? 1 : 0, f.caffeine ? 1 : 0, f.recorded_at]);
  } else {
    const all = (await loadMealFeedback(userId)).filter((row) => row.meal_id !== f.meal_id);
    await Preferences.set({ key: webKey(userId), value: JSON.stringify([...all, f]) });
  }
  changed();
}

export async function deleteMealFeedback(userId: string, mealId: string): Promise<void> {
  if (isAndroid()) await localDb.run("DELETE FROM local_meal_feedback WHERE meal_id = ? AND user_id = ?", [mealId, userId]);
  else {
    const all = await loadMealFeedback(userId);
    await Preferences.set({ key: webKey(userId), value: JSON.stringify(all.filter((row) => row.meal_id !== mealId)) });
  }
  changed();
}

/** Current ingredients of rated meals; the Android read is SQLite-only so analysis works offline. */
export async function loadFeedbackItems(userId: string, feedback: MealFeedback[]): Promise<{ meal_id: string; name: string | null }[]> {
  if (!feedback.length) return [];
  if (isAndroid()) {
    const rows = await localDb.query<{ data_json: string }>(
      "SELECT data_json FROM local_cloud_rows WHERE source_table = 'meal_items' AND parent_id IN (SELECT meal_id FROM local_meal_feedback WHERE user_id = ?)", [userId]);
    return rows.map((row) => JSON.parse(row.data_json));
  }
  const ids = feedback.map((f) => f.meal_id);
  const out: { meal_id: string; name: string | null }[] = [];
  for (let i = 0; i < ids.length; i += 50) {
    const { data, error } = await cloudRepository.from("meal_items").select("meal_id, name").in("meal_id", ids.slice(i, i + 50));
    if (error) throw error;
    out.push(...(data ?? []));
  }
  return out;
}

// Kept until the meal list is ready, so a notification tapped from a closed app still opens the right meal.
let requestedMealId: string | null = null;
export function requestMealFeedback(mealId: string) {
  requestedMealId = mealId;
  window.dispatchEvent(new Event(FEEDBACK_REQUESTED));
}
export const pendingMealFeedback = () => requestedMealId;
export const clearMealFeedbackRequest = () => { requestedMealId = null; };
