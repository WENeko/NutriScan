import { startOfDay, subDays } from "date-fns";
import { cloudRepository } from "@/services/local-db/cloud-repository";
import { readSessionsInRange, type ExerciseSession } from "@/services/training-days";

export interface BodyMeasurement {
  id?: string;
  user_id: string;
  recorded_at: string;
  weight_kg: number | null;
  body_fat_percent: number | null;
  muscle_mass_kg: number | null;
  lean_mass_kg?: number | null;
  bone_mass_kg?: number | null;
  active_calories_kcal?: number | null;
  source?: string | null;
  created_at?: string;
}

export type BodyMeasurementValues = Pick<BodyMeasurement, "weight_kg" | "body_fat_percent" | "muscle_mass_kg">;
export interface BodyMeasurementDraft { weight: string; bodyFat: string; muscleMass: string }

function optionalDecimal(raw: string, label: string, min: number, max: number): number | null {
  const normalized = raw.trim().replace(",", ".");
  if (!normalized) return null;
  const value = Number(normalized);
  if (!Number.isFinite(value) || value < min || value > max) {
    throw new Error(`${label} doit être compris entre ${min} et ${max}.`);
  }
  return value;
}

/** Empty fields stay unknown; comma and dot decimals are both accepted. */
export function parseBodyMeasurementDraft(draft: BodyMeasurementDraft): BodyMeasurementValues {
  const values = {
    weight_kg: optionalDecimal(draft.weight, "Le poids", 1, 500),
    body_fat_percent: optionalDecimal(draft.bodyFat, "La masse grasse", 0, 100),
    muscle_mass_kg: optionalDecimal(draft.muscleMass, "La masse musculaire", 1, 500),
  };
  if (Object.values(values).every((value) => value === null)) {
    throw new Error("Renseignez au moins une mesure.");
  }
  return values;
}

export function hasBodyMeasurementData(row: BodyMeasurement): boolean {
  return (
    row.weight_kg != null ||
    row.body_fat_percent != null ||
    row.muscle_mass_kg != null ||
    row.bone_mass_kg != null ||
    row.lean_mass_kg != null
  );
}

/** One logical measurement per user/date; all pages are read for the journal. */
export async function listBodyMeasurements(userId: string): Promise<BodyMeasurement[]> {
  const rows: BodyMeasurement[] = [];
  const PAGE = 500;
  for (let offset = 0; ; offset += PAGE) {
    const { data, error } = await cloudRepository
      .from("body_composition")
      .select("*")
      .eq("user_id", userId)
      .order("recorded_at", { ascending: false })
      .order("created_at", { ascending: false })
      .range(offset, offset + PAGE - 1);
    if (error) throw error;
    rows.push(...((data || []) as BodyMeasurement[]));
    if (!data || data.length < PAGE) break;
  }
  return rows.filter(hasBodyMeasurementData);
}

export async function updateBodyMeasurement(userId: string, recordedAt: string, values: BodyMeasurementValues): Promise<void> {
  const { error } = await cloudRepository
    .from("body_composition")
    .update(values)
    .eq("user_id", userId)
    .eq("recorded_at", recordedAt);
  if (error) throw error;
}

export async function deleteBodyMeasurement(userId: string, recordedAt: string): Promise<void> {
  const { error } = await cloudRepository
    .from("body_composition")
    .delete()
    .eq("user_id", userId)
    .eq("recorded_at", recordedAt);
  if (error) throw error;
}

/** Approved native sessions only, with no calorie or body-measurement inference. */
export async function listExerciseSessions(allowedSources: string[], now = new Date(), days = 90): Promise<ExerciseSession[]> {
  if (!allowedSources.length) return [];
  const allowed = new Set(allowedSources);
  const sessions = await readSessionsInRange(startOfDay(subDays(now, days - 1)), now);
  const unique = new Map<string, ExerciseSession>();
  for (const session of sessions) {
    const start = new Date(session.start_time);
    const end = new Date(session.end_time);
    if (!allowed.has(session.source_package) || !Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) || end <= start) continue;
    unique.set(`${session.source_package}|${session.start_time}|${session.end_time}`, session);
  }
  return [...unique.values()].sort((a, b) => Date.parse(b.start_time) - Date.parse(a.start_time));
}

export function sessionDurationMinutes(session: Pick<ExerciseSession, "start_time" | "end_time">): number {
  const duration = Date.parse(session.end_time) - Date.parse(session.start_time);
  return Number.isFinite(duration) && duration > 0 ? Math.round(duration / 60000) : 0;
}

const SOURCE_LABELS: Record<string, string> = {
  "com.garmin.android.apps.connectmobile": "Garmin",
  "com.strava": "Strava",
  "com.samsung.android.shealth": "Samsung Health",
  "com.google.android.apps.fitness": "Google Fit",
  "com.fitbit.FitbitMobile": "Fitbit",
};
export function exerciseSourceLabel(packageName: string): string {
  return SOURCE_LABELS[packageName] || packageName || "Santé Connect";
}
