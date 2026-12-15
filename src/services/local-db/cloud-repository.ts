import { supabase as client } from "@/integrations/supabase/client";
import { Capacitor } from "@capacitor/core";
import { readLocal as defaultReadLocal, BACKGROUND_REFRESH_TABLES, LOCAL_REFRESHED_EVENT, type Call } from "./local-read";

/** Signature of returned rows, used to notice cloud-only changes (widget entries, other devices). */
const rowsSignature = (data: any) => JSON.stringify((Array.isArray(data) ? data : data ? [data] : []).map((r: any) => [r.id ?? r.meal_id, r.updated_at ?? null]).sort());
import { mirrorRows, MIRRORED_TABLES, markMirrorFailure, patchLocalRows } from "./shadow-write";

/** Ids deleted locally whose cloud delete is still in flight: background pulls must not resurrect them. */
const pendingDeletes = new Set<string>();
/** Last cloud signature already applied per query, so an unresolvable difference never loops refreshes. */
const appliedSignatures = new Map<string, string>();

const mutations = new Set(["insert", "upsert", "update", "delete"]);

/** Preserve the existing SDK/read/auth contract; mirror only successful returned writes. */
export function createCloudRepository<T extends { from: (...args: any[]) => any }>(
  source: T,
  enabled = () => Capacitor.getPlatform() === "android",
  mirror = mirrorRows,
  readLocal: (table: string, calls: Call[]) => Promise<any> = defaultReadLocal,
  patch: (table: string, ids: string[], values: Record<string, any>) => Promise<void> = patchLocalRows,
): T {
  return new Proxy(source, {
    get(target, property) {
      if (property !== "from") {
        const value = Reflect.get(target, property);
        return typeof value === "function" ? value.bind(target) : value;
      }
      return (table: string) => {
        if (!enabled() || !MIRRORED_TABLES.has(table)) return target.from(table);
        let operation: string | undefined;
        let selection: string | undefined;
        let execution: Promise<any> | undefined;
        const calls: Call[] = [];
        const wrap = (builder: any): any => new Proxy(builder, {
          get(query, method) {
            if (method === "then") return (resolve: any, reject: any) => {
              execution ??= (async () => {
                if (!operation) {
                  // Phase 2: SQLite first, cloud fallback with background self-heal of full rows.
                  const local = await readLocal(table, calls);
                  if (local) {
                    if (BACKGROUND_REFRESH_TABLES.has(table)) {
                      // Instant local display; non-blocking cloud pull mirrors new rows and asks screens to refresh once.
                      void Promise.resolve(query).then(async (response: any) => {
                        if (response?.error || !response?.data) return;
                        const cloudRows = (Array.isArray(response.data) ? response.data : [response.data]).filter((r: any) => !pendingDeletes.has(String(r.id)));
                        const signature = rowsSignature(cloudRows);
                        const queryKey = `${table}:${JSON.stringify(calls)}`;
                        if (signature === rowsSignature(local.data) || appliedSignatures.get(queryKey) === signature) return;
                        appliedSignatures.set(queryKey, signature);
                        const sel = calls.find(([m]) => m === "select")?.[1];
                        if (sel === undefined || sel === "*") {
                          if (cloudRows.length) await mirror(table, "save", cloudRows);
                          // Rows deleted elsewhere (cloud) vanish locally when the query returned its full set.
                          const range = calls.find(([m]) => m === "range");
                          const complete = Array.isArray(response.data) && !calls.some(([m]) => m === "limit") && (!range || response.data.length < range[2] - range[1] + 1);
                          if (complete && table === "meals" && Array.isArray(local.data)) {
                            const ids = new Set(cloudRows.map((r: any) => String(r.id)));
                            const gone = local.data.filter((r: any) => r?.id && !ids.has(String(r.id)));
                            if (gone.length) await mirror(table, "delete", gone);
                          }
                          if (typeof window !== "undefined") window.dispatchEvent(new Event(LOCAL_REFRESHED_EVENT));
                        }
                      }).catch(() => undefined);
                    }
                    return local;
                  }
                  const response = await query;
                  const sel = calls.find(([m]) => m === "select")?.[1];
                  if (!response.error && response.data && (sel === undefined || sel === "*")) {
                    const rows = Array.isArray(response.data) ? response.data : [response.data];
                    void mirror(table, "save", rows).catch(() => undefined);
                  }
                  return response;
                }
                // Local-first delete/update by id: SQLite changes at once; the cloud follows.
                const idCall = calls.find(([m, col]) => m === "eq" && col === "id");
                const localId = idCall?.[2] != null ? String(idCall[2]) : undefined;
                if (localId && (operation === "delete" || operation === "update")) {
                  try {
                    if (operation === "delete") { pendingDeletes.add(localId); await mirror(table, "delete", [{ id: localId }]); }
                    else await patch(table, [localId], calls.find(([m]) => m === "update")?.[1] ?? {});
                  } catch { await markMirrorFailure(); }
                  if (selection === undefined) {
                    void Promise.resolve(operation === "update" ? query.select("*") : query).then(async (response: any) => {
                      if (response?.error) { await markMirrorFailure(); return; }
                      const rows = Array.isArray(response?.data) ? response.data : response?.data ? [response.data] : [];
                      if (operation === "update" && rows.length) await mirror(table, "save", rows);
                    }).catch(() => markMirrorFailure()).finally(() => { setTimeout(() => pendingDeletes.delete(localId), 30_000); });
                    return { data: null, error: null, count: null, status: 204, statusText: "No Content" };
                  }
                }
                // Obtain the actual persisted rows, including server IDs/defaults; never mirror input guesses.
                const response = await (operation && selection === undefined ? query.select("*") : query);
                if (operation && !response.error) {
                  let rows = Array.isArray(response.data) ? response.data : response.data ? [response.data] : [];
                  if (rows.length === 0 && operation === "delete" && localId) rows = [{ id: localId }];
                  try { await mirror(table, operation === "delete" ? "delete" : "save", rows); }
                  catch { await markMirrorFailure(); }
                }

                // Unselected mutations historically return null. Keep that public contract.
                if (operation && selection === undefined) return { ...response, data: null };
                if (operation && selection && selection !== "*" && response.data) {
                  // Preserve ordinary select projections. Nested selections keep their SDK shape plus full columns.
                  const fields = selection.split(",").map((key) => key.trim());
                  if (fields.every((key) => /^[a-z_][a-z_0-9]*$/i.test(key))) {
                    const project = (row: any) => Object.fromEntries(fields.map((key) => [key, row[key]]));
                    return { ...response, data: Array.isArray(response.data) ? response.data.map(project) : project(response.data) };
                  }
                }
                return response;
              })();
              return execution.then(resolve, reject);
            };
            const value = Reflect.get(query, method);
            if (typeof value !== "function") return value;
            return (...args: any[]) => {
              if (mutations.has(String(method))) operation = String(method);
              calls.push([String(method), ...args]);
              if (method === "select" && operation) {
                selection = args[0] ?? "*";
                args[0] = selection === "*" ? "*" : `*,${selection}`;
              }
              const next = value.apply(query, args);
              return next && typeof next.then === "function" ? wrap(next) : next;
            };
          },
        });
        return wrap(target.from(table));
      };
    },
  });
}

export const cloudRepository = createCloudRepository(client);
