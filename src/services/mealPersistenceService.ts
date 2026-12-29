/**
 * Persistance des repas — écriture unique dans Lovable Cloud (Supabase géré).
 *
 * Note sécurité : l'ancien pont vers une "BDD perso" externe a été retiré.
 * Il envoyait un secret partagé depuis le navigateur vers des edge functions
 * en service_role qui ne vérifiaient pas cryptographiquement le JWT, ce qui
 * permettait de forger des requêtes au nom de n'importe quel utilisateur.
 */

import { cloudRepository as supabase } from "@/services/local-db/cloud-repository";
import { enqueueOutbox } from "@/services/local-db/outbox";
import { localDb } from "@/services/local-db/sqlite-client";
import { writeMirrorRows, markMirrorFailure } from "@/services/local-db/shadow-write";
import { appLogger } from "./appLogger";
import {
  buildStdNutrients,
  buildCustomNutrients,
  type CustomNutrientDef,
} from "@/utils/nutrients-helpers";
import { writeMealToHealthConnect } from "./nutritionWriter";
import { normalizeWorkoutContext, type WorkoutContext } from "@/utils/metabolic-quality";

const PERSO_ENABLED = false;

export type MealItemWithMicros = {
  food_name?: string;
  name?: string;
  calories: number;
  proteins: number;
  carbs: number;
  fats: number;
  quantity?: number;
  estimated_weight_g?: number;
  unit_count?: number;
  unit_label?: string;
  unit_weight_g?: number;
  fiber?: number;
  sugar?: number;
  saturated_fat?: number;
  sodium_mg?: number;
  potassium_mg?: number;
  magnesium_mg?: number;
  calcium_mg?: number;
  iron_mg?: number;
  zinc_mg?: number;
  omega3_mg?: number;
  vitamin_b_mg?: number;
  vitamin_b9_mcg?: number;
  vitamin_b12_mcg?: number;
  vitamin_c_mg?: number;
  vitamin_d_mcg?: number;
  vitamin_e_mg?: number;
  [extra: string]: unknown;
};

interface SaveMealParams {
  userId: string;
  /** Notification retries reuse an identity and require an atomic local commit. */
  stableId?: string;
  requireLocal?: boolean;
  mealData: {
    meal_name: string;
    total_calories: number;
    total_proteins: number;
    total_carbs: number;
    total_fats: number;
    image_url?: string | null;
    timestamp?: string;
    peri_workout?: WorkoutContext;
    workout_context_locked?: boolean;
    raw_ai_analysis?: string | null;
    raw_text_input?: string | null;
    is_confirmed?: boolean;
    is_favorite?: boolean;
    source?: string;
    model_used?: string | null;
    confidence_score?: number | null;
    /** Distance de prise de vue (mètres), si connue — permet le recalcul ultérieur. */
    capture_distance_m?: number | null;
  };
  items: MealItemWithMicros[];
}

function buildMealRow(m: SaveMealParams["mealData"], userId: string) {
  return {
    user_id: userId,
    meal_name: m.meal_name,
    total_calories: m.total_calories,
    total_proteins: m.total_proteins,
    total_carbs: m.total_carbs,
    total_fats: m.total_fats,
    timestamp: m.timestamp ?? new Date().toISOString(),
    peri_workout: normalizeWorkoutContext(m.peri_workout),
    workout_context_locked: m.workout_context_locked ?? false,
    image_url: m.image_url ?? null,
    raw_ai_analysis: m.raw_ai_analysis ?? null,
    raw_text_input: m.raw_text_input ?? null,
    is_confirmed: m.is_confirmed ?? true,
    source: m.source ?? "ai",
    model_used: m.model_used ?? null,
    confidence_score: m.confidence_score ?? null,
    capture_distance_m: m.capture_distance_m ?? null,
  };
}

function buildItemRows(
  items: MealItemWithMicros[],
  mealId: string,
  customDefs: CustomNutrientDef[] = [],
) {
  return items.map((it) => {
    const qtyNumeric =
      it.quantity ??
      (it.unit_count && it.unit_weight_g ? it.unit_count * it.unit_weight_g : 100);
    return {
      meal_id: mealId,
      name: it.food_name || it.name || "Aliment",
      quantity: String(qtyNumeric),
      calories: it.calories,
      proteins: it.proteins,
      carbs: it.carbs,
      fats: it.fats,
      unit_count: it.unit_count ?? null,
      unit_label: it.unit_label ?? null,
      unit_weight_g: it.unit_weight_g ?? null,
      nutrients_std: buildStdNutrients(it as Record<string, unknown>),
      nutrients_custom: buildCustomNutrients(it as Record<string, unknown>, customDefs),
      micro_sources: ((it as Record<string, unknown>).microSources ?? (it as Record<string, unknown>).micro_sources ?? null) as Record<string, string> | null,
    };
  });
}

async function loadCustomNutrientDefs(userId: string): Promise<CustomNutrientDef[]> {
  const { data } = await supabase
    .from("profiles")
    .select("custom_nutrients")
    .eq("user_id", userId)
    .single();
  const arr = Array.isArray((data as any)?.custom_nutrients) ? (data as any).custom_nutrients : [];
  return arr as CustomNutrientDef[];
}

// ------------------------------------------------------------------
// Bridge (désactivé) — les stubs sont conservés pour compatibilité UI.
// ------------------------------------------------------------------
export interface PersoBridgeResult {
  ok: boolean;
  status?: number;
  error?: string;
  itemsInserted?: number;
}

export async function callPersoBridge(
  _path?: string,
  _body?: Record<string, unknown>,
): Promise<PersoBridgeResult> {
  return { ok: false, error: "personal DB bridge disabled" };
}

export async function pingPersoBridge(_userId?: string): Promise<PersoBridgeResult> {
  return { ok: false, error: "personal DB bridge disabled" };
}

export function isPersonalDbEnabled() {
  return PERSO_ENABLED;
}

// ------------------------------------------------------------------
// Main write (Lovable Cloud only)
// ------------------------------------------------------------------
export const saveMealWithDualWrite = async ({ userId, mealData, items, stableId, requireLocal = false }: SaveMealParams) => {
  appLogger.info("MealSave", "Démarrage sauvegarde local-first", {
    userId,
    name: mealData.meal_name,
    items: items?.length || 0,
  });

  const mealId = stableId ?? crypto.randomUUID();
  const nowIso = new Date().toISOString();
  const baseMeal = buildMealRow(mealData, userId);
  const localMeal = {
    id: mealId,
    ...baseMeal,
    is_favorite: mealData.is_favorite ?? false,
    created_at: nowIso,
    updated_at: nowIso,
  };

  const customDefs = items?.length ? await loadCustomNutrientDefs(userId) : [];
  const itemRows = items?.length
    ? buildItemRows(items, mealId, customDefs).map((it) => ({
        id: crypto.randomUUID(),
        created_at: nowIso,
        ...it,
      }))
    : [];

  // 1. Écriture immédiate dans SQLite local (< 10 ms)
  try {
    if (requireLocal) {
      await localDb.batch([
        ...[{ table: "meals", rows: [localMeal] }, { table: "meal_items", rows: itemRows }].flatMap(({ table, rows }) => rows.map(row => ({
          sql: "INSERT OR IGNORE INTO local_cloud_rows (source_table, record_key, user_id, parent_id, data_json) VALUES (?, ?, ?, ?, ?)",
          values: [table, JSON.stringify([row.id]), userId, table === "meal_items" ? mealId : null, JSON.stringify(row)],
        }))),
      ]);
    } else {
      await writeMirrorRows("meals", "save", [localMeal], userId);
    }
    if (!requireLocal && itemRows.length > 0) {
      await writeMirrorRows("meal_items", "save", itemRows, userId);
    }
  } catch (err) {
    if (requireLocal) throw err;
    appLogger.error("MealSave", "Echec écriture SQLite locale", err);
    await markMirrorFailure();
  }

  // 2. Flux Cloud et Health Connect en tâche de fond complètement découplée
  enqueueOutbox({ table: "meals", op: stableId ? "upsert" : "insert", payload: [localMeal], filters: [] });
  if (itemRows.length > 0) enqueueOutbox({ table: "meal_items", op: "insert", payload: itemRows, filters: [] });

  void writeMealToHealthConnect(mealId, mealData, items).catch(() => {});

  return { lovable: localMeal, personal: null as PersoBridgeResult | null };
};

