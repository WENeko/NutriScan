import { supabase as client } from "@/integrations/supabase/client";
import { mirrorRows, markMirrorFailure, recordKey } from "./shadow-write";
import { flushWidgetWrites, hasPendingWidgetWrites } from "./widget-outbox";

/** A cloud write waiting to be replicated. SQLite already holds the result; the cloud only follows. */
export type OutboxOp = { table: string; op: "insert" | "upsert" | "update" | "delete"; payload?: any; options?: any; filters: [string, ...any[]][] };

const KEY = "nutriscan_outbox_v1";
const load = (): OutboxOp[] => { try { return JSON.parse(localStorage.getItem(KEY) ?? "[]"); } catch { return []; } };
let queue: OutboxOp[] = load();
let flushing = false;
let timer: ReturnType<typeof setTimeout> | undefined;
const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(queue)); } catch { /* kept in memory */ } };
const safeKey = (table: string, row: any) => { try { return recordKey(table, row); } catch { return undefined; } };

export const outboxPending = (table?: string) => (table ? queue.some((o) => o.table === table) : queue.length > 0);

export function enqueueOutbox(op: OutboxOp): void {
  queue.push(op);
  persist();
  void flushOutbox();
}

/** Replays queued writes in order. Network/auth failures keep the queue; rejected writes are dropped and flagged. */
export async function flushOutbox(source: any = client): Promise<void> {
  if (flushing) return;
  flushing = true;
  try {
    // Replay native creates before app edits/deletes; both queues retain their own durable records.
    if (!await flushWidgetWrites(source)) return;
    while (queue.length) {
      const { data } = await source.auth.getSession();
      if (!data?.session) break;
      const o = queue[0];
      let res: any;
      try {
        let q = o.op === "delete" ? source.from(o.table).delete() : source.from(o.table)[o.op](o.payload, o.options);
        for (const [m, ...args] of o.filters) q = q[m](...args);
        res = await (o.op === "delete" ? q : q.select("*"));
      } catch { res = { error: { message: "network" } }; }
      const err = res?.error;
      if (err && (!err.code || String(err.code).startsWith("PGRST3"))) break;
      queue.shift();
      persist();
      if (err) { if (err.code !== "23505") await markMirrorFailure(); continue; }
      const rows: any[] = Array.isArray(res.data) ? res.data : [];
      if (o.op === "delete" || !rows.length) continue;
      try {
        // Server-normalised identities (timestamps) replace the local guess so no duplicate remains.
        const cloudKeys = new Set(rows.map((r) => safeKey(o.table, r)));
        const input = o.op === "update" ? [] : Array.isArray(o.payload) ? o.payload : [o.payload];
        const stale = input.filter((r: any) => { const k = safeKey(o.table, r); return k && !cloudKeys.has(k); });
        if (stale.length) await mirrorRows(o.table, "delete", stale);
        if (stale.length || !outboxPending(o.table)) await mirrorRows(o.table, "save", rows);
      } catch { /* local copy stays authoritative */ }
    }
  } catch { /* retried later */ } finally {
    flushing = false;
    if ((queue.length || await hasPendingWidgetWrites()) && !timer) timer = setTimeout(() => { timer = undefined; void flushOutbox(); }, 30_000);
  }
}

if (typeof window !== "undefined") {
  window.addEventListener("online", () => void flushOutbox());
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") void flushOutbox(); });
  setTimeout(() => void flushOutbox(), 2_000);
}
