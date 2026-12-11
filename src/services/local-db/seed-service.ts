import { supabase } from "@/integrations/supabase/client";
import { Preferences } from "@capacitor/preferences";
import { localDb } from "./sqlite-client";
import { MIRRORED_TABLES, MIRROR_REPAIR_KEY, withMirrorLock, writeMirrorRows, recordKey } from "./shadow-write";

export interface SeedProgress { phase: string; progress: number; total: number; isComplete: boolean; error?: string }
export type SeedProgressCallback = (progress: SeedProgress) => void;
const PAGE_SIZE = 200;
export const SEED_COMPLETED_KEY = "nutriscan_local_seed_v2";
let running: Promise<{ success: boolean; stats: Record<string, number> }> | undefined;

/** One import at a time; concurrent successful writes are queued behind it, never overwritten by seed. */
export function runInitialSeed(onProgress?: SeedProgressCallback): Promise<{ success: boolean; stats: Record<string, number> }> {
  running ??= withMirrorLock(async () => {
    const stats = { meals: 0, photos: 0, bodyMeasurements: 0, goals: 0 };
    const total = MIRRORED_TABLES.size;
    try {
      await localDb.init();
      const { data, error } = await supabase.auth.getUser();
      if (error || !data.user) throw new Error("Connectez-vous pour rapatrier vos données.");
      const userId = data.user.id;
      const completionKey = `${SEED_COMPLETED_KEY}:${userId}`;
      const { value } = await Preferences.get({ key: completionKey });
      if (value === "true") return { success: true, stats };
      const parents: Record<string, string[]> = { meals: [], custom_foods: [] };
      let progress = 0;
      for (const table of MIRRORED_TABLES) {
        onProgress?.({ phase: table, progress, total, isComplete: false });
        const parentTable = table === "meal_items" ? "meals" : table === "recipe_ingredients" ? "custom_foods" : undefined;
        const parentColumn = table === "meal_items" ? "meal_id" : "custom_food_id";
        const groups: (string[] | undefined)[] = [];
        if (parentTable) {
          const ids = parents[parentTable];
          for (let i = 0; i < ids.length; i += 100) groups.push(ids.slice(i, i + 100));
        } else groups.push(undefined);
        const seen = new Set<string>();
        for (const ids of groups) {
          for (let offset = 0; ; offset += PAGE_SIZE) {
            let query = (supabase as any).from(table).select("*");
            query = ids ? query.in(parentColumn, ids) : query.eq("user_id", userId);
            const orderColumn = table === "training_day_overrides" ? "local_date" : table === "user_api_keys" ? "user_id" : "id";
            const { data: rows, error: readError } = await query.order(orderColumn).range(offset, offset + PAGE_SIZE - 1);
            if (readError) throw new Error(`Transfert incomplet : ${table}. Réessayez à la prochaine connexion.`);
            await writeMirrorRows(table, "save", rows ?? [], userId);
            for (const row of rows ?? []) seen.add(recordKey(table, row));
            if (table === "meals" || table === "custom_foods") parents[table].push(...(rows ?? []).map((row: any) => row.id));
            if (table === "meals") { stats.meals += rows.length; stats.photos += rows.filter((row: any) => row.image_url).length; }
            if (table === "body_composition") stats.bodyMeasurements += rows.length;
            if (table === "goals_history") stats.goals += rows.length;
            if (!rows || rows.length < PAGE_SIZE) break;
          }
        }
        // Reconcile missed deletions only after a complete successful table read.
        const oldRows = await localDb.query<{ record_key: string }>(
          "SELECT record_key FROM local_cloud_rows WHERE source_table = ? AND user_id = ?", [table, userId]);
        await localDb.batch(oldRows.filter((row) => !seen.has(row.record_key)).map((row) => ({
          sql: "DELETE FROM local_cloud_rows WHERE source_table = ? AND record_key = ? AND user_id = ?",
          values: [table, row.record_key, userId],
        })));
        progress++;
      }
      await Preferences.set({ key: MIRROR_REPAIR_KEY, value: "false" });
      // Persist completion before reporting success, independently of the dialog lifecycle.
      try { localStorage.setItem(completionKey, "true"); } catch {}
      await Preferences.set({ key: completionKey, value: "true" });
      onProgress?.({ phase: "Terminé", progress: total, total, isComplete: true });
      return { success: true, stats };
    } catch (error) {
      onProgress?.({ phase: "Transfert interrompu", progress: 0, total, isComplete: false,
        error: error instanceof Error ? error.message : "Le transfert local n'a pas pu être terminé." });
      return { success: false, stats };
    }
  }).finally(() => { running = undefined; });
  return running;
}
