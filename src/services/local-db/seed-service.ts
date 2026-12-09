import { supabase } from "@/integrations/supabase/client";
import { localDb } from "./sqlite-client";
import { LOCAL_USER_ID } from "./schema";
import { saveMealPhotoLocally } from "./local-media";

export interface SeedProgress {
  phase: string;
  progress: number;
  total: number;
  isComplete: boolean;
  error?: string;
}

export type SeedProgressCallback = (progress: SeedProgress) => void;

/**
 * Récupère l'intégralité des données distantes pour peupler la base SQLite locale
 * et stocker les photos de repas sur l'appareil.
 */
export async function runInitialSeed(
  onProgress?: SeedProgressCallback
): Promise<{ success: boolean; stats: Record<string, number> }> {
  const stats: Record<string, number> = {
    meals: 0,
    photos: 0,
    bodyMeasurements: 0,
    goals: 0,
  };

  try {
    const { data: authData } = await supabase.auth.getUser();
    const user = authData?.user;
    if (!user) {
      throw new Error("Aucun utilisateur connecté pour le transfert initial.");
    }

    // Initialisation des tables SQLite
    await localDb.execute("PRAGMA foreign_keys = ON;");

    // 1. Profil utilisateur
    onProgress?.({ phase: "Profil utilisateur", progress: 0, total: 5, isComplete: false });
    const { data: profile } = await supabase
      .from("profiles")
      .select("*")
      .eq("user_id", user.id)
      .maybeSingle();

    if (profile) {
      await localDb.run(
        `INSERT OR REPLACE INTO local_profile (
          id, user_id, email, gender, age, height_cm, date_of_birth, activity_level,
          bmr, bmr_method, morphotype, goals_mode, mass_gain_phase, phase_adjust_mode, phase_adjust_value,
          target_weight_kg, target_body_fat_percent, target_muscle_mass_kg,
          goals, calorie_cycling, meal_targets, sport_preset, sport_allowed_sources,
          custom_nutrients, custom_charts, micro_overrides, routing_config,
          selected_ai_provider_id, selected_ai_model, ai_coach_prompt,
          is_athlete, is_menopausal, is_pregnant, is_smoker, expert_mode, lovable_ai_enabled
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          profile.id, LOCAL_USER_ID, profile.email, profile.gender, profile.age, profile.height_cm, profile.date_of_birth, profile.activity_level,
          profile.bmr, profile.bmr_method, profile.morphotype, profile.goals_mode, profile.mass_gain_phase, profile.phase_adjust_mode, profile.phase_adjust_value,
          profile.target_weight_kg, profile.target_body_fat_percent, profile.target_muscle_mass_kg,
          JSON.stringify(profile.goals ?? {}), JSON.stringify(profile.calorie_cycling ?? {}), profile.meal_targets ? JSON.stringify(profile.meal_targets) : null,
          profile.sport_preset, JSON.stringify(profile.sport_allowed_sources ?? []),
          JSON.stringify(profile.custom_nutrients ?? {}), JSON.stringify(profile.custom_charts ?? []),
          JSON.stringify(profile.micro_overrides ?? {}), JSON.stringify(profile.routing_config ?? {}),
          profile.selected_ai_provider_id, profile.selected_ai_model, profile.ai_coach_prompt,
          profile.is_athlete ? 1 : 0, profile.is_menopausal ? 1 : 0, profile.is_pregnant ? 1 : 0, profile.is_smoker ? 1 : 0,
          profile.expert_mode ? 1 : 0, profile.lovable_ai_enabled ? 1 : 0,
        ]
      );
    }

    // 2. Composition corporelle & pesées
    onProgress?.({ phase: "Composition corporelle", progress: 1, total: 5, isComplete: false });
    const { data: bodyComp } = await supabase
      .from("body_composition")
      .select("*")
      .eq("user_id", user.id)
      .order("recorded_at", { ascending: true });

    if (bodyComp && bodyComp.length > 0) {
      for (const b of bodyComp) {
        await localDb.run(
          `INSERT OR REPLACE INTO local_body_composition (
            id, user_id, recorded_at, weight_kg, body_fat_percent, muscle_mass_kg, lean_mass_kg, bone_mass_kg, active_calories_kcal, source
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [b.id, LOCAL_USER_ID, b.recorded_at, b.weight_kg, b.body_fat_percent, b.muscle_mass_kg, b.lean_mass_kg, b.bone_mass_kg, b.active_calories_kcal, b.source]
        );
      }
      stats.bodyMeasurements = bodyComp.length;
    }

    // 3. Historique des cibles
    onProgress?.({ phase: "Historique nutritionnel", progress: 2, total: 5, isComplete: false });
    const { data: goalsHistory } = await supabase
      .from("goals_history")
      .select("*")
      .eq("user_id", user.id);

    if (goalsHistory && goalsHistory.length > 0) {
      for (const g of goalsHistory) {
        await localDb.run(
          `INSERT OR REPLACE INTO local_goals_history (
            id, user_id, recorded_at, calories, proteins, carbs, fats, goals_mode, source
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [g.id, LOCAL_USER_ID, g.recorded_at, g.calories, g.proteins, g.carbs, g.fats, g.goals_mode, g.source]
        );
      }
      stats.goals = goalsHistory.length;
    }

    // 4. Repas et ingrédients
    onProgress?.({ phase: "Repas et aliments", progress: 3, total: 5, isComplete: false });
    const { data: meals } = await supabase
      .from("meals")
      .select("*, meal_items(*)")
      .eq("user_id", user.id)
      .order("timestamp", { ascending: true });

    if (meals && meals.length > 0) {
      for (const m of meals) {
        let localImageUri = m.image_url;
        if (m.image_url) {
          localImageUri = await saveMealPhotoLocally(m.id, m.image_url);
          stats.photos += 1;
        }

        await localDb.run(
          `INSERT OR REPLACE INTO local_meals (
            id, user_id, timestamp, meal_name, image_url, total_calories, total_proteins, total_carbs, total_fats,
            peri_workout, workout_context_locked, is_confirmed, is_favorite, source, model_used, confidence_score,
            capture_distance_m, parent_meal_id, raw_ai_analysis, raw_text_input
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            m.id, LOCAL_USER_ID, m.timestamp, m.meal_name, localImageUri, m.total_calories, m.total_proteins, m.total_carbs, m.total_fats,
            m.peri_workout, m.workout_context_locked ? 1 : 0, m.is_confirmed ? 1 : 0, m.is_favorite ? 1 : 0, m.source, m.model_used, m.confidence_score,
            m.capture_distance_m, m.parent_meal_id, m.raw_ai_analysis, m.raw_text_input,
          ]
        );

        const items = (m as any).meal_items;
        if (items && Array.isArray(items)) {
          for (const item of items) {
            await localDb.run(
              `INSERT OR REPLACE INTO local_meal_items (
                id, meal_id, food_name, grams, calories, proteins, carbs, fats, fiber, micronutrients, source, confidence, iqm_score, iqm_coverage
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
              [
                item.id, m.id, item.food_name, item.grams, item.calories, item.proteins, item.carbs, item.fats, item.fiber ?? 0,
                JSON.stringify(item.micronutrients ?? {}), item.source, item.confidence, item.iqm_score, item.iqm_coverage,
              ]
            );
          }
        }
      }
      stats.meals = meals.length;
    }

    onProgress?.({ phase: "Terminé", progress: 5, total: 5, isComplete: true });
    return { success: true, stats };
  } catch (err: any) {
    onProgress?.({
      phase: "Erreur",
      progress: 0,
      total: 5,
      isComplete: false,
      error: err?.message ?? "Échec du transfert initial",
    });
    return { success: false, stats };
  }
}
