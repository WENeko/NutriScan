import { Preferences } from "@capacitor/preferences";
import { localDb, type SqlStatement } from "./sqlite-client";
import { captureMealPhoto } from "./local-media";

// Exact cloud records are canonical for phase 2; legacy v1 tables remain untouched.
export const MIRRORED_TABLES = new Set([
  "profiles", "meals", "meal_items", "body_composition", "goals_history",
  "training_day_overrides", "sport_activity_samples", "custom_foods", "recipe_ingredients",
  "water_logs", "sleep_logs", "coach_messages", "user_api_keys", "user_provider_keys",
]);
export const MIRROR_REPAIR_KEY = "nutriscan_local_mirror_needs_repair";
let pending: Promise<unknown> = Promise.resolve();
export function withMirrorLock<T>(work: () => Promise<T>): Promise<T> {
  const result = pending.then(work);
  pending = result.catch(() => {});
  return result;
}
export async function markMirrorFailure(): Promise<void> {
  // No record/credential content is ever logged. Cloud remains the recovery source.
  try { await Preferences.set({ key: MIRROR_REPAIR_KEY, value: "true" }); } catch { /* cloud success must stay success */ }
}

const composite: Record<string, string[]> = {
  profiles: ["user_id"], user_api_keys: ["user_id"], body_composition: ["user_id", "recorded_at"],
  goals_history: ["user_id", "recorded_at"], training_day_overrides: ["user_id", "local_date"],
  sport_activity_samples: ["user_id", "source_package", "start_time", "end_time"],
  user_provider_keys: ["user_id", "provider_id"],
};
/** Tables whose local identity is the row id, so a new row can be created on the phone. */
export const hasIdKey = (table: string) => MIRRORED_TABLES.has(table) && !composite[table];

export function recordKey(table: string, row: Record<string, any>): string {
  const keys = composite[table] ?? ["id"];
  if (keys.some((key) => row[key] === undefined || row[key] === null)) throw new Error("Identité locale manquante");
  return JSON.stringify(keys.map((key) => row[key]));
}

export async function writeMirrorRows(table: string, operation: "save" | "delete", rows: Record<string, any>[], ownerId?: string): Promise<void> {
  if (!MIRRORED_TABLES.has(table) || rows.length === 0) return;
  const statements: SqlStatement[] = [];
  // One owner lookup per distinct parent instead of one native round-trip per ingredient.
  const owners = new Map<string, string | null>();
  if (operation === "save") {
    const missing = [...new Set(rows.filter((r) => !(r.user_id ?? ownerId) && (r.meal_id || r.custom_food_id)).map((r) => String(r.meal_id ?? r.custom_food_id)))];
    if (missing.length) {
      const parentTable = rows.some((r) => r.meal_id) ? "meals" : "custom_foods";
      const found = await localDb.query<{ user_id: string; record_key: string }>(
        `SELECT user_id, record_key FROM local_cloud_rows WHERE source_table = ? AND record_key IN (${missing.map(() => "?").join(",")})`,
        [parentTable, ...missing.map((id) => JSON.stringify([id]))]);
      for (const f of found) { try { owners.set(JSON.parse(f.record_key)[0], f.user_id); } catch { /* ignore */ } }
      if (missing.length === 1 && found.length === 1 && !found[0].record_key) owners.set(missing[0], found[0].user_id);
    }
  }
  for (const row of rows) {
    const key = recordKey(table, row);
    let owner = row.user_id ?? ownerId ?? null;
    if (!owner && operation === "save" && (row.meal_id || row.custom_food_id)) owner = owners.get(String(row.meal_id ?? row.custom_food_id)) ?? null;
    if (operation === "delete") {
      statements.push({ sql: "DELETE FROM local_cloud_rows WHERE source_table = ? AND record_key = ?", values: [table, key] });
      if (table === "meals") {
        statements.push({ sql: "DELETE FROM local_cloud_rows WHERE source_table = 'meal_items' AND parent_id = ?", values: [row.id] });
        statements.push({ sql: "DELETE FROM local_media WHERE meal_id = ?", values: [row.id] });
      }
      if (table === "custom_foods") statements.push({ sql: "DELETE FROM local_cloud_rows WHERE source_table = 'recipe_ingredients' AND parent_id = ?", values: [row.id] });
    } else {
      statements.push({
        sql: `INSERT INTO local_cloud_rows (source_table, record_key, user_id, parent_id, data_json)
          VALUES (?, ?, ?, ?, ?) ON CONFLICT(source_table, record_key) DO UPDATE SET
          user_id = excluded.user_id, parent_id = excluded.parent_id, data_json = excluded.data_json`,
        values: [table, key, owner, row.meal_id ?? row.custom_food_id ?? null, JSON.stringify(row)],
      });
    }
  }
  await localDb.batch(statements);
  if (table === "meals" && operation === "save") {
    // Téléchargement non bloquant en tâche de fond pour ne pas geler le seed ni l'UI
    for (const row of rows) {
      if (row.image_url) void captureMealPhoto(row.id, row.image_url);
    }
  }

}

/** Local-first update of id-keyed rows: merge the patch into the stored record before the cloud answers. */
export function patchLocalRows(table: string, ids: string[], patch: Record<string, any>): Promise<void> {
  return withMirrorLock(async () => {
    if (!MIRRORED_TABLES.has(table) || !ids.length) return;
    const keys = ids.map((id) => JSON.stringify([id]));
    const found = await localDb.query<{ record_key: string; data_json: string }>(
      `SELECT record_key, data_json FROM local_cloud_rows WHERE source_table = ? AND record_key IN (${keys.map(() => "?").join(",")})`, [table, ...keys]);
    await localDb.batch(found.map((f) => ({
      sql: "UPDATE local_cloud_rows SET data_json = ? WHERE source_table = ? AND record_key = ?",
      values: [JSON.stringify({ ...JSON.parse(f.data_json), ...patch }), table, f.record_key],
    })));
  });
}

/** Local-first insert/upsert: merge into the stored record and return the resulting rows. Throws without a full identity. */
export function upsertLocalRows(table: string, rows: Record<string, any>[]): Promise<Record<string, any>[]> {
  return withMirrorLock(async () => {
    const keys = rows.map((r) => recordKey(table, r));
    const found = await localDb.query<{ record_key: string; data_json: string }>(
      `SELECT record_key, data_json FROM local_cloud_rows WHERE source_table = ? AND record_key IN (${keys.map(() => "?").join(",")})`, [table, ...keys]);
    const old = new Map(found.map((f) => [f.record_key, JSON.parse(f.data_json)]));
    const merged = rows.map((r, i) => ({ ...old.get(keys[i]), ...r }));
    await writeMirrorRows(table, "save", merged);
    return merged;
  });
}

export function mirrorRows(table: string, operation: "save" | "delete", rows: Record<string, any>[]): Promise<void> {
  return withMirrorLock(() => writeMirrorRows(table, operation, rows));
}
