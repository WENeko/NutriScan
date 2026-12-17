import { Capacitor } from "@capacitor/core";
import { localDb } from "./sqlite-client";

let initialized: Promise<void> | undefined;
function init() {
  return initialized ??= localDb.execute("CREATE TABLE IF NOT EXISTS local_widget_outbox (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, data_json TEXT NOT NULL);")
    .catch((error) => { initialized = undefined; throw error; });
}

/** Fail closed: an unreadable queue must never allow a pull to erase local widget meals. */
export async function hasPendingWidgetWrites(): Promise<boolean> {
  if (Capacitor.getPlatform() !== "android") return false;
  try {
    await init();
    return (await localDb.query("SELECT id FROM local_widget_outbox LIMIT 1")).length > 0;
  } catch { return true; }
}

/** Native transaction owns this queue. Only successful, idempotent replication removes it. */
export async function flushWidgetWrites(source: any): Promise<boolean> {
  if (Capacitor.getPlatform() !== "android") return true;
  await init();
  const { data } = await source.auth.getSession();
  const userId = data?.session?.user?.id;
  if (!userId) return false;
  const rows = await localDb.query<{ id: string; data_json: string }>(
    "SELECT id, data_json FROM local_widget_outbox WHERE user_id = ? ORDER BY rowid", [userId]);
  for (const row of rows) {
    const operations = JSON.parse(row.data_json);
    for (const op of operations) {
      if (!["meals", "meal_items"].includes(op.table) || !Array.isArray(op.payload)) return false;
      // Re-check identity before each request (sign-out/account changes during replication).
      const current = await source.auth.getSession();
      if (current.data?.session?.user?.id !== userId) return false;
      const { error } = await source.from(op.table).upsert(op.payload, { onConflict: "id" });
      if (error) return false;
    }
    await localDb.run("DELETE FROM local_widget_outbox WHERE id = ? AND user_id = ?", [row.id, userId]);
  }
  return true;
}