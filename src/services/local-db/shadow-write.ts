import { localDb } from "./sqlite-client";
import { LOCAL_USER_ID } from "./schema";

/**
 * Module de double écriture silencieuse (Shadow-Write).
 * Chaque fonction s'exécute en tâche de fond sans jamais bloquer
 * ni faire échouer le flux principal de l'application.
 */

export async function shadowSaveMeal(meal: any, items?: any[]): Promise<void> {
  try {
    const mealId = meal.id || crypto.randomUUID();
    await localDb.run(
      `INSERT OR REPLACE INTO local_meals (
        id, user_id, timestamp, meal_name, image_url,
        total_calories, total_proteins, total_carbs, total_fats,
        peri_workout, workout_context_locked, is_confirmed, is_favorite,
        source, model_used, confidence_score, capture_distance_m,
        parent_meal_id, raw_ai_analysis, raw_text_input, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)`,
      [
        mealId,
        LOCAL_USER_ID,
        meal.timestamp || new Date().toISOString(),
        meal.meal_name || null,
        meal.image_url || null,
        Number(meal.total_calories || 0),
        Number(meal.total_proteins || 0),
        Number(meal.total_carbs || 0),
        Number(meal.total_fats || 0),
        meal.peri_workout || "none",
        meal.workout_context_locked ? 1 : 0,
        meal.is_confirmed !== false ? 1 : 0,
        meal.is_favorite ? 1 : 0,
        meal.source || "manual",
        meal.model_used || null,
        meal.confidence_score ?? null,
        meal.capture_distance_m ?? null,
        meal.parent_meal_id || null,
        typeof meal.raw_ai_analysis === "object" ? JSON.stringify(meal.raw_ai_analysis) : meal.raw_ai_analysis || null,
        meal.raw_text_input || null,
      ]
    );

    if (items && items.length > 0) {
      await localDb.run("DELETE FROM local_meal_items WHERE meal_id = ?", [mealId]);
      for (const item of items) {
        const itemId = item.id || crypto.randomUUID();
        await localDb.run(
          `INSERT OR REPLACE INTO local_meal_items (
            id, meal_id, food_name, grams, calories, proteins, carbs, fats, fiber,
            micronutrients, source, confidence, iqm_score, iqm_coverage
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            itemId,
            mealId,
            item.food_name || "Aliment",
            Number(item.grams || 0),
            Number(item.calories || 0),
            Number(item.proteins || 0),
            Number(item.carbs || 0),
            Number(item.fats || 0),
            Number(item.fiber || 0),
            typeof item.micronutrients === "object" ? JSON.stringify(item.micronutrients) : item.micronutrients || "{}",
            item.source || "manual",
            item.confidence ?? null,
            item.iqm_score ?? null,
            item.iqm_coverage ?? null,
          ]
        );
      }
    }
  } catch (err) {
    console.warn("[shadow-write] Échec shadowSaveMeal (non-bloquant):", err);
  }
}

export async function shadowDeleteMeal(mealId: string): Promise<void> {
  try {
    await localDb.run("DELETE FROM local_meal_items WHERE meal_id = ?", [mealId]);
    await localDb.run("DELETE FROM local_meals WHERE id = ?", [mealId]);
  } catch (err) {
    console.warn("[shadow-write] Échec shadowDeleteMeal (non-bloquant):", err);
  }
}

export async function shadowSaveBodyComposition(entry: {
  id?: string;
  recorded_at: string;
  weight_kg?: number | null;
  body_fat_percent?: number | null;
  muscle_mass_kg?: number | null;
  lean_mass_kg?: number | null;
  bone_mass_kg?: number | null;
  active_calories_kcal?: number | null;
  source?: string;
}): Promise<void> {
  try {
    const id = entry.id || `${LOCAL_USER_ID}_${entry.recorded_at}`;
    await localDb.run(
      `INSERT OR REPLACE INTO local_body_composition (
        id, user_id, recorded_at, weight_kg, body_fat_percent, muscle_mass_kg,
        lean_mass_kg, bone_mass_kg, active_calories_kcal, source
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        LOCAL_USER_ID,
        entry.recorded_at,
        entry.weight_kg ?? null,
        entry.body_fat_percent ?? null,
        entry.muscle_mass_kg ?? null,
        entry.lean_mass_kg ?? null,
        entry.bone_mass_kg ?? null,
        entry.active_calories_kcal ?? null,
        entry.source || "manual",
      ]
    );
  } catch (err) {
    console.warn("[shadow-write] Échec shadowSaveBodyComposition (non-bloquant):", err);
  }
}

export async function shadowSaveGoalsHistory(entry: {
  id?: string;
  recorded_at: string;
  calories: number;
  proteins: number;
  carbs: number;
  fats: number;
  goals_mode?: string;
  source?: string;
}): Promise<void> {
  try {
    const id = entry.id || `${LOCAL_USER_ID}_${entry.recorded_at}`;
    await localDb.run(
      `INSERT OR REPLACE INTO local_goals_history (
        id, user_id, recorded_at, calories, proteins, carbs, fats, goals_mode, source
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        LOCAL_USER_ID,
        entry.recorded_at,
        entry.calories,
        entry.proteins,
        entry.carbs,
        entry.fats,
        entry.goals_mode || "scientific",
        entry.source || "manual",
      ]
    );
  } catch (err) {
    console.warn("[shadow-write] Échec shadowSaveGoalsHistory (non-bloquant):", err);
  }
}

export async function shadowSaveWaterLog(entry: {
  id?: string;
  date: string;
  amount_ml: number;
}): Promise<void> {
  try {
    const id = entry.id || crypto.randomUUID();
    await localDb.run(
      `INSERT INTO local_water_logs (id, user_id, date, amount_ml) VALUES (?, ?, ?, ?)`,
      [id, LOCAL_USER_ID, entry.date, entry.amount_ml]
    );
  } catch (err) {
    console.warn("[shadow-write] Échec shadowSaveWaterLog (non-bloquant):", err);
  }
}
