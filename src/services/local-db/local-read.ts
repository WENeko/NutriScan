import { Preferences } from "@capacitor/preferences";
import { localDb } from "./sqlite-client";
import { SEED_COMPLETED_KEY } from "./seed-service";

/** Phase 2 step 1: tables read SQLite-first. Others stay cloud-only. */
export const LOCAL_READ_TABLES = new Set(["profiles", "meals", "meal_items", "body_composition", "custom_foods", "goals_history", "training_day_overrides", "water_logs"]);
/** Tables written outside the app (home-screen widget): shown locally, then refreshed from the cloud in background. */
export const BACKGROUND_REFRESH_TABLES = new Set(["meals", "meal_items"]);
export const LOCAL_REFRESHED_EVENT = "nutriscan:local-refreshed";
export type Call = [string, ...any[]];
export const FILTERS = new Set(["eq", "neq", "in", "gt", "gte", "lt", "lte", "is"]);
const SUPPORTED = new Set([...FILTERS, "select", "order", "limit", "range", "not", "single", "maybeSingle"]);

/** Pure evaluation of a simple PostgREST chain; returns undefined when unsupported (→ cloud). */
export function evaluate(rows: any[], calls: Call[]): { data: any; error: null } | undefined {
  if (calls.some(([m]) => !SUPPORTED.has(m))) return undefined;
  const sel = calls.find(([m]) => m === "select")?.[1] ?? "*";
  if (typeof sel !== "string" || /[()!:]/.test(sel)) return undefined;
  let out = rows.slice();
  for (const [m, col, val] of calls) {
    if (!FILTERS.has(m)) continue;
    const cmp = (r: any) => {
      const v = r[col];
      switch (m) {
        case "eq": return v === val || String(v) === String(val);
        case "neq": return String(v) !== String(val);
        case "in": return (val as any[]).map(String).includes(String(v));
        case "is": return val === null ? v == null : v === val;
        case "gt": return v != null && v > val;
        case "gte": return v != null && v >= val;
        case "lt": return v != null && v < val;
        case "lte": return v != null && v <= val;
      }
    };
    out = out.filter(cmp);
  }
  for (const [m, col, op, val] of calls) {
    if (m !== "not") continue;
    if (op !== "is" || val !== null) return undefined;
    out = out.filter((r) => r[col] != null);
  }
  for (const [m, col, opts] of calls.filter(([m]) => m === "order").reverse()) {
    const asc = opts?.ascending !== false;
    out.sort((a, b) => (a[col] === b[col] ? 0 : (a[col] > b[col] ? 1 : -1) * (asc ? 1 : -1)));
  }
  const limit = calls.find(([m]) => m === "limit")?.[1];
  if (typeof limit === "number") out = out.slice(0, limit);
  const range = calls.find(([m]) => m === "range");
  if (range) out = out.slice(range[1], range[2] + 1);
  if (sel.trim() !== "*") {
    const f = sel.split(",").map((k) => k.trim());
    out = out.map((r) => Object.fromEntries(f.map((k) => [k, r[k] ?? null])));
  }
  const single = calls.find(([m]) => m === "single" || m === "maybeSingle")?.[0];
  if (single === "single") return out.length <= 1 ? { data: out[0] ?? null, error: null } : undefined;
  if (single === "maybeSingle") return out.length > 1 ? undefined : { data: out[0] ?? null, error: null };
  return { data: out, error: null };
}

/** Undefined = unsupported or incomplete locally; empty SQLite results are authoritative after seeding. */
export async function readLocal(table: string, calls: Call[]): Promise<{ data: any; error: null } | undefined> {
  try {
    if (!LOCAL_READ_TABLES.has(table)) return undefined;
    let owner = calls.find(([m, c]) => m === "eq" && c === "user_id")?.[2];
    if (!owner && table === "meal_items") {
      const filter = calls.find(([m, c]) => (m === "eq" || m === "in") && c === "meal_id");
      const ids = filter?.[0] === "in" && Array.isArray(filter[2]) ? filter[2].map(String) : filter?.[0] === "eq" ? [String(filter[2])] : [];
      const uniqueIds = [...new Set(ids)];
      if (!uniqueIds.length) return undefined;
      const keys = uniqueIds.map((id) => JSON.stringify([id]));
      const parents = await localDb.query<{ user_id: string }>(
        `SELECT DISTINCT user_id, record_key FROM local_cloud_rows WHERE source_table = 'meals' AND record_key IN (${keys.map(() => "?").join(",")})`, keys);
      if (parents.length !== uniqueIds.length || parents.some((row) => row.user_id !== parents[0].user_id)) return undefined;
      owner = parents[0].user_id;
    }
    if (!owner) {
      const id = calls.find(([m, c]) => m === "eq" && c === "id")?.[2];
      if (id != null) owner = (await localDb.query<{ user_id: string }>(
        "SELECT user_id FROM local_cloud_rows WHERE source_table = ? AND record_key = ?", [table, JSON.stringify([String(id)])]))[0]?.user_id;
    }
    if (!owner) return undefined;
    const localFlag = typeof localStorage !== "undefined" ? localStorage.getItem(`${SEED_COMPLETED_KEY}:${owner}`) : null;
    if (localFlag !== "true") {
      const { value } = await Preferences.get({ key: `${SEED_COMPLETED_KEY}:${owner}` });
      if (value !== "true") return undefined;
      try { localStorage.setItem(`${SEED_COMPLETED_KEY}:${owner}`, "true"); } catch {}
    }

    let raw: { data_json: string }[];
    const idCall = calls.find(([m, c]) => m === "eq" && c === "id");
    const idInCall = calls.find(([m, c]) => m === "in" && c === "id");
    const parentCall = table === "meal_items" ? calls.find(([m, c]) => (m === "eq" || m === "in") && c === "meal_id") : undefined;

    if (idCall && idCall[2] != null) {
      raw = await localDb.query<{ data_json: string }>(
        "SELECT data_json FROM local_cloud_rows WHERE source_table = ? AND record_key = ?",
        [table, JSON.stringify([String(idCall[2])])]
      );
    } else if (idInCall && Array.isArray(idInCall[2]) && idInCall[2].length > 0) {
      const keys = idInCall[2].map((id) => JSON.stringify([String(id)]));
      raw = await localDb.query<{ data_json: string }>(
        `SELECT data_json FROM local_cloud_rows WHERE source_table = ? AND record_key IN (${keys.map(() => "?").join(",")})`,
        [table, ...keys]
      );
    } else if (parentCall) {
      const pIds = parentCall[0] === "in" && Array.isArray(parentCall[2]) ? parentCall[2].map(String) : [String(parentCall[2])];
      raw = await localDb.query<{ data_json: string }>(
        `SELECT data_json FROM local_cloud_rows WHERE source_table = ? AND parent_id IN (${pIds.map(() => "?").join(",")})`,
        [table, ...pIds]
      );
    } else {
      raw = await localDb.query<{ data_json: string }>(
        "SELECT data_json FROM local_cloud_rows WHERE source_table = ? AND user_id = ?",
        [table, owner]
      );
    }
    return evaluate(raw.map((r) => JSON.parse(r.data_json)), calls);
  } catch { return undefined; }
}
