import { supabase } from "@/integrations/supabase/client";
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
 * Récupère l'intégralité des données de l'utilisateur connecté sur le backend
 * pour peupler le stockage local et rapatrier les images de repas.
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

    // 1. Profil
    onProgress?.({ phase: "Profil utilisateur", progress: 0, total: 5, isComplete: false });
    const { data: profile } = await supabase
      .from("profiles")
      .select("*")
      .eq("user_id", user.id)
      .maybeSingle();

    // 2. Composition corporelle & pesées
    onProgress?.({ phase: "Composition corporelle", progress: 1, total: 5, isComplete: false });
    const { data: bodyComp } = await supabase
      .from("body_composition")
      .select("*")
      .eq("user_id", user.id)
      .order("recorded_at", { ascending: true });
    stats.bodyMeasurements = bodyComp?.length ?? 0;

    // 3. Historique des cibles
    onProgress?.({ phase: "Historique nutritionnel", progress: 2, total: 5, isComplete: false });
    const { data: goalsHistory } = await supabase
      .from("goals_history")
      .select("*")
      .eq("user_id", user.id);
    stats.goals = goalsHistory?.length ?? 0;

    // 4. Repas et ingrédients
    onProgress?.({ phase: "Repas et aliments", progress: 3, total: 5, isComplete: false });
    const { data: meals } = await supabase
      .from("meals")
      .select("*, meal_items(*)")
      .eq("user_id", user.id)
      .order("timestamp", { ascending: true });
    stats.meals = meals?.length ?? 0;

    // 5. Rapatriement des photos de repas
    onProgress?.({ phase: "Téléchargement des photos", progress: 4, total: 5, isComplete: false });
    if (meals && meals.length > 0) {
      for (const meal of meals) {
        if (meal.image_url) {
          await saveMealPhotoLocally(meal.id, meal.image_url);
          stats.photos += 1;
        }
      }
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
