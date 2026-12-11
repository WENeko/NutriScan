import { supabase as client } from "@/integrations/supabase/client";
import { Capacitor } from "@capacitor/core";
import { readLocal as defaultReadLocal, type Call } from "./local-read";
import { mirrorRows, MIRRORED_TABLES, markMirrorFailure } from "./shadow-write";

const mutations = new Set(["insert", "upsert", "update", "delete"]);

/** Preserve the existing SDK/read/auth contract; mirror only successful returned writes. */
export function createCloudRepository<T extends { from: (...args: any[]) => any }>(
  source: T,
  enabled = () => Capacitor.getPlatform() === "android",
  mirror = mirrorRows,
  readLocal: (table: string, calls: Call[]) => Promise<any> = defaultReadLocal,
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
                  if (local) return local;
                  const response = await query;
                  const sel = calls.find(([m]) => m === "select")?.[1];
                  if (!response.error && response.data && (sel === undefined || sel === "*")) {
                    const rows = Array.isArray(response.data) ? response.data : [response.data];
                    void mirror(table, "save", rows).catch(() => undefined);
                  }
                  return response;
                }
                // Obtain the actual persisted rows, including server IDs/defaults; never mirror input guesses.
                const response = await (operation && selection === undefined ? query.select("*") : query);
                if (operation && !response.error) {
                  const rows = Array.isArray(response.data) ? response.data : response.data ? [response.data] : [];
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
