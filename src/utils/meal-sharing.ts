import { z } from "zod";
import { NUTRIENTS_STD_LIST } from "@/utils/nutrition-logic";
import { normalizeWorkoutContext, type WorkoutContext } from "@/utils/metabolic-quality";
import type { CustomNutrientDef } from "@/utils/nutrients-helpers";

export const QR_CHAR_LIMIT = 2000;
export const MAX_COMPRESSED_CHARS = 32_768;
export const MAX_COMPRESSED_BYTES = 24_576;
export const MAX_DECOMPRESSED_BYTES = 131_072;
export const MAX_DECOMPRESS_RATIO = 50;
export const DECOMPRESS_TIMEOUT_MS = 1500;
export const MIN_PORTION_PCT = 25;
export const MAX_PORTION_PCT = 250;

const STD_KEYS = new Set(NUTRIENTS_STD_LIST.map((n) => n.key));
const BLOCK_RE = /\[NUTRISCAN:v1:([A-Za-z0-9_-]+)\]/;
const BARE_RE = /NUTRISCAN:v1:([A-Za-z0-9_-]+)/;
const URI_RE = /nutriscan:\/\/meal#([A-Za-z0-9_-]+)/i;

export class MealShareError extends Error {
  constructor(
    public readonly code: "invalid_format" | "too_large" | "corrupted" | "ratio_exceeded" | "timeout" | "unsupported_version",
    message: string,
  ) {
    super(message);
    this.name = "MealShareError";
  }
}

export interface SharedMealItem {
  name: string;
  weight_g: number;
  calories: number;
  proteins: number;
  carbs: number;
  fats: number;
  barcode?: string;
  catalog_id?: string;
  unit_count?: number;
  unit_label?: string;
  unit_weight_g?: number;
  nutrients_std: Record<string, number>;
  nutrients_custom?: Record<string, number>;
}

export interface SharedMealV1 {
  v: 1;
  name: string;
  peri_workout?: WorkoutContext;
  items: SharedMealItem[];
  custom_defs?: { key: string; label: string; unit: string }[];
}

export interface EncodedSharedMeal {
  data: string;
  block: string;
  uri: string;
  summary: string;
  fullText: string;
  exceedsQrLimit: boolean;
}

const numNonNeg = z.number().finite().min(0).max(1_000_000);
const numMap = z.record(z.string().min(1).max(40), numNonNeg);

const wireItemSchema = z.object({
  n: z.string().trim().min(1).max(160),
  w: numNonNeg,
  c: numNonNeg,
  p: numNonNeg,
  g: numNonNeg,
  l: numNonNeg,
  bc: z.string().max(40).optional(),
  cid: z.string().max(80).optional(),
  uc: numNonNeg.optional(),
  ul: z.string().max(40).optional(),
  uw: numNonNeg.optional(),
  s: numMap.optional(),
  x: numMap.optional(),
});

const wireMealSchema = z.object({
  v: z.literal(1),
  n: z.string().trim().min(1).max(160),
  pw: z.string().max(24).optional(),
  cd: z.array(z.tuple([z.string().min(1).max(40), z.string().min(1).max(60), z.string().min(1).max(12)])).max(60).optional(),
  it: z.array(wireItemSchema).min(1).max(100),
});

function toBase64Url(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]!);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function fromBase64Url(str: string): Uint8Array {
  if (!/^[A-Za-z0-9_-]+$/.test(str)) throw new MealShareError("corrupted", "Code de partage invalide ou tronqué.");
  const b64 = str.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (str.length % 4)) % 4);
  try {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  } catch {
    throw new MealShareError("corrupted", "Code de partage corrompu.");
  }
}

async function deflateBytes(input: Uint8Array): Promise<Uint8Array> {
  const stream = new CompressionStream("deflate-raw");
  const writer = stream.writable.getWriter();
  // Lire pendant l'écriture : attendre la fin de l'écriture avant de lire bloque CompressionStream.
  const writePromise = writer.write(input as unknown as BufferSource).then(() => writer.close());
  const reader = stream.readable.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    chunks.push(value);
    size += value.byteLength;
  }
  await writePromise;
  const output = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { output.set(chunk, offset); offset += chunk.byteLength; }
  return output;
}

async function inflateGuarded(compressed: Uint8Array): Promise<Uint8Array> {
  if (compressed.byteLength === 0 || compressed.byteLength > MAX_COMPRESSED_BYTES) {
    throw new MealShareError("too_large", "Repas partagé trop volumineux.");
  }
  const maxAllowed = Math.min(MAX_DECOMPRESSED_BYTES, Math.max(4096, compressed.byteLength * MAX_DECOMPRESS_RATIO));
  const ds = new DecompressionStream("deflate-raw");
  const writer = ds.writable.getWriter();
  const writePromise = writer.write(compressed as unknown as BufferSource).then(() => writer.close()).catch(() => {});
  const reader = ds.readable.getReader();

  const readAll = async (): Promise<Uint8Array> => {
    const chunks: Uint8Array[] = [];
    let total = 0;
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > MAX_DECOMPRESSED_BYTES) {
          await reader.cancel();
          throw new MealShareError("too_large", "Données décompressées trop volumineuses.");
        }
        if (total > maxAllowed) {
          await reader.cancel();
          throw new MealShareError("ratio_exceeded", "Payload suspect rejeté (ratio de compression anormal).");
        }
        chunks.push(value);
      }
    } catch (err) {
      if (err instanceof MealShareError) throw err;
      throw new MealShareError("corrupted", "Repas partagé tronqué ou corrompu.");
    }
    await writePromise;
    const out = new Uint8Array(total);
    let off = 0;
    for (const c of chunks) { out.set(c, off); off += c.byteLength; }
    return out;
  };

  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      readAll(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          void reader.cancel();
          reject(new MealShareError("timeout", "Décodage trop long, annulé par sécurité."));
        }, DECOMPRESS_TIMEOUT_MS);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

const r1 = (v: number) => Math.round(v * 10) / 10;
/** Micros can be tiny (B12, D): one decimal would erase them. */
const r3 = (v: number) => Math.round(v * 1000) / 1000;
const known = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : null;
};

export function computeMealTotals(items: SharedMealItem[]) {
  return items.reduce(
    (acc, it) => ({
      calories: Math.round(acc.calories + it.calories),
      proteins: r1(acc.proteins + it.proteins),
      carbs: r1(acc.carbs + it.carbs),
      fats: r1(acc.fats + it.fats),
    }),
    { calories: 0, proteins: 0, carbs: 0, fats: 0 },
  );
}

/** Unrounded resize of one ingredient; scaleSharedMeal does the final rounding. */
export function resizeSharedItem(it: SharedMealItem, weight: number): SharedMealItem {
  if (!(it.weight_g > 0)) return it;
  const f = Math.max(0, weight) / it.weight_g;
  const map = (m: Record<string, number>) => Object.fromEntries(Object.entries(m).map(([k, v]) => [k, v * f]));
  return {
    ...it, weight_g: it.weight_g * f, calories: it.calories * f, proteins: it.proteins * f, carbs: it.carbs * f, fats: it.fats * f,
    unit_count: it.unit_count ? it.unit_count * f : undefined,
    nutrients_std: map(it.nutrients_std),
    nutrients_custom: it.nutrients_custom && map(it.nutrients_custom),
  };
}

export function scaleSharedMeal(meal: SharedMealV1, portionPct: number) {
  const clamped = Math.min(MAX_PORTION_PCT, Math.max(MIN_PORTION_PCT, Math.round(portionPct)));
  const factor = clamped / 100;
  const items: SharedMealItem[] = meal.items.map((it) => {
    const newWeight = it.weight_g > 0 ? Math.max(1, Math.round(it.weight_g * factor)) : 0;
    const eff = it.weight_g > 0 ? newWeight / it.weight_g : factor;
    const std: Record<string, number> = {};
    for (const [k, v] of Object.entries(it.nutrients_std)) {
      if (STD_KEYS.has(k) && Number.isFinite(v) && v >= 0) std[k] = r3(v * eff);
    }
    const custom: Record<string, number> = {};
    if (it.nutrients_custom) {
      for (const [k, v] of Object.entries(it.nutrients_custom)) {
        if (Number.isFinite(v) && v >= 0) custom[k] = r3(v * eff);
      }
    }
    return {
      ...it,
      weight_g: newWeight,
      calories: Math.round(it.calories * eff),
      proteins: r1(it.proteins * eff),
      carbs: r1(it.carbs * eff),
      fats: r1(it.fats * eff),
      unit_count: it.unit_count ? r1(it.unit_count * eff) : undefined,
      nutrients_std: std,
      nutrients_custom: Object.keys(custom).length ? custom : undefined,
    };
  });
  return { portionPct: clamped, items, totals: computeMealTotals(items) };
}

export function extractSharedMealToken(raw: string): string | null {
  const text = raw.trim();
  if (!text) return null;
  const m = text.match(BLOCK_RE) || text.match(URI_RE) || text.match(BARE_RE);
  return m?.[1] ?? null;
}

export async function encodeSharedMeal(meal: SharedMealV1): Promise<EncodedSharedMeal> {
  const wire = {
    v: 1 as const,
    n: meal.name.trim().slice(0, 160) || "Repas partagé",
    ...(meal.peri_workout && meal.peri_workout !== "none" ? { pw: meal.peri_workout } : {}),
    ...(meal.custom_defs?.length ? { cd: meal.custom_defs.filter((d) => d.key.length <= 40).slice(0, 60).map((d) => [d.key, d.label.slice(0, 60) || d.key, d.unit.slice(0, 12) || "-"] as [string, string, string]) } : {}),
    it: meal.items.map((it) => {
      const s: Record<string, number> = {};
      for (const [k, v] of Object.entries(it.nutrients_std || {})) {
        if (STD_KEYS.has(k) && Number.isFinite(v) && v >= 0) s[k] = r3(v);
      }
      const x: Record<string, number> = {};
      for (const [k, v] of Object.entries(it.nutrients_custom || {})) {
        if (k.length <= 40 && Number.isFinite(v) && v >= 0) x[k] = r3(v);
      }
      return {
        n: it.name.trim().slice(0, 160) || "Aliment",
        w: Math.max(0, Math.round(it.weight_g)),
        c: Math.max(0, Math.round(it.calories)),
        p: Math.max(0, r1(it.proteins)),
        g: Math.max(0, r1(it.carbs)),
        l: Math.max(0, r1(it.fats)),
        ...(it.barcode ? { bc: it.barcode } : {}),
        ...(it.catalog_id ? { cid: it.catalog_id } : {}),
        ...(it.unit_count ? { uc: r1(it.unit_count) } : {}),
        ...(it.unit_label ? { ul: it.unit_label.slice(0, 40) } : {}),
        ...(it.unit_weight_g ? { uw: r1(it.unit_weight_g) } : {}),
        ...(Object.keys(s).length ? { s } : {}),
        ...(Object.keys(x).length ? { x } : {}),
      };
    }),
  };

  const jsonBytes = new TextEncoder().encode(JSON.stringify(wire));
  const compressed = await deflateBytes(jsonBytes);
  const data = toBase64Url(compressed);
  const block = `[NUTRISCAN:v1:${data}]`;
  const uri = `nutriscan://meal#${data}`;
  const totals = computeMealTotals(meal.items);
  const summary = `🍽️ ${wire.n} (${totals.calories} kcal · ${Math.round(totals.proteins)}g P · ${Math.round(totals.carbs)}g G · ${Math.round(totals.fats)}g L)`;
  const fullText = `${summary}\n${block}\n${uri}`;
  return { data, block, uri, summary, fullText, exceedsQrLimit: block.length > QR_CHAR_LIMIT };
}

export async function decodeSharedMealInput(
  raw: string,
  knownCustomKeys?: string[],
): Promise<{ meal: SharedMealV1; ignoredCustomKeys: string[] }> {
  const token = extractSharedMealToken(raw);
  let parsedJson: unknown;
  if (token) {
    if (token.length > MAX_COMPRESSED_CHARS) {
      throw new MealShareError("too_large", "Code de partage trop volumineux.");
    }
    const bytes = fromBase64Url(token);
    const inflated = await inflateGuarded(bytes);
    try {
      parsedJson = JSON.parse(new TextDecoder().decode(inflated));
    } catch {
      throw new MealShareError("corrupted", "Contenu JSON du repas corrompu.");
    }
  } else if (raw.trim().startsWith("{")) {
    if (raw.length > MAX_DECOMPRESSED_BYTES) {
      throw new MealShareError("too_large", "Fichier .nutrimeal trop volumineux.");
    }
    try {
      parsedJson = JSON.parse(raw.trim());
    } catch {
      throw new MealShareError("corrupted", "Fichier .nutrimeal invalide.");
    }
  } else {
    throw new MealShareError("invalid_format", "Aucun repas NutriScan valide détecté.");
  }

  if (parsedJson && typeof parsedJson === "object" && "v" in parsedJson && (parsedJson as any).v !== 1) {
    throw new MealShareError("unsupported_version", "Version de partage non prise en charge.");
  }
  const validated = wireMealSchema.safeParse(parsedJson);
  if (!validated.success) {
    throw new MealShareError("corrupted", "Structure du repas invalide ou incomplète.");
  }

  const w = validated.data;
  const knownSet = knownCustomKeys ? new Set(knownCustomKeys) : null;
  const ignored = new Set<string>();

  const items: SharedMealItem[] = w.it.map((it) => {
    const std: Record<string, number> = {};
    if (it.s) {
      for (const [k, v] of Object.entries(it.s)) {
        if (STD_KEYS.has(k)) std[k] = v;
      }
    }
    const custom: Record<string, number> = {};
    if (it.x) {
      for (const [k, v] of Object.entries(it.x)) {
        if (!knownSet || knownSet.has(k)) custom[k] = v;
        else ignored.add(k);
      }
    }
    return {
      name: it.n,
      weight_g: it.w,
      calories: it.c,
      proteins: it.p,
      carbs: it.g,
      fats: it.l,
      barcode: it.bc,
      catalog_id: it.cid,
      unit_count: it.uc,
      unit_label: it.ul,
      unit_weight_g: it.uw,
      nutrients_std: std,
      nutrients_custom: Object.keys(custom).length ? custom : undefined,
    };
  });

  const custom_defs = w.cd
    ?.filter(([k]) => !knownSet || knownSet.has(k))
    .map(([key, label, unit]) => ({ key, label, unit }));

  return {
    meal: {
      v: 1,
      name: w.n,
      peri_workout: normalizeWorkoutContext(w.pw),
      items,
      ...(custom_defs?.length ? { custom_defs } : {}),
    },
    ignoredCustomKeys: Array.from(ignored),
  };
}

export function buildSharedMealFromRows(
  meal: { meal_name?: string | null; peri_workout?: string | null },
  rows: Record<string, any>[],
  customDefs: CustomNutrientDef[] = [],
): SharedMealV1 {
  const usedCustomKeys = new Set<string>();
  const items: SharedMealItem[] = rows.map((row) => {
    const stdSource = (row.nutrients_std || {}) as Record<string, unknown>;
    const std: Record<string, number> = {};
    for (const { key } of NUTRIENTS_STD_LIST) {
      const val = known(stdSource[key] ?? row[key]);
      if (val !== null) std[key] = val;
    }
    const customSource = (row.nutrients_custom || {}) as Record<string, unknown>;
    const custom: Record<string, number> = {};
    for (const [k, rawVal] of Object.entries(customSource)) {
      const val = known(rawVal);
      if (val !== null) {
        custom[k] = val;
        usedCustomKeys.add(k);
      }
    }
    const parsedW = parseFloat(String(row.quantity ?? "").replace(/[^\d.,-]/g, "").replace(",", "."));
    const weight_g = Number.isFinite(parsedW) && parsedW > 0
      ? parsedW
      : (Number(row.unit_count) && Number(row.unit_weight_g) ? Number(row.unit_count) * Number(row.unit_weight_g) : 100);
    return {
      name: row.name || "Aliment",
      weight_g,
      calories: Number(row.calories) || 0,
      proteins: Number(row.proteins) || 0,
      carbs: Number(row.carbs) || 0,
      fats: Number(row.fats) || 0,
      barcode: typeof row.barcode === "string" && row.barcode ? row.barcode : undefined,
      unit_count: Number(row.unit_count) || undefined,
      unit_label: typeof row.unit_label === "string" && row.unit_label ? row.unit_label : undefined,
      unit_weight_g: Number(row.unit_weight_g) || undefined,
      nutrients_std: std,
      nutrients_custom: Object.keys(custom).length ? custom : undefined,
    };
  });

  const defs = customDefs
    .filter((d) => usedCustomKeys.has(d.key))
    .map((d) => ({ key: d.key, label: d.label, unit: d.unit }));

  return {
    v: 1,
    name: meal.meal_name || "Repas partagé",
    peri_workout: normalizeWorkoutContext(meal.peri_workout),
    items,
    ...(defs.length ? { custom_defs: defs } : {}),
  };
}
