import { cloudRepository } from "./local-db/cloud-repository";
import type { CandidateFood } from "@/utils/gap-suggestions";

export async function loadRecentFoodCandidates(userId: string): Promise<CandidateFood[]> {
  try {
    const sinceDate = new Date();
    sinceDate.setDate(sinceDate.getDate() - 30);
    const sinceStr = sinceDate.toISOString();

    // 1. Récupérer les repas des 30 derniers jours
    const { data: recentMeals } = await cloudRepository
      .from("meals")
      .select("id")
      .eq("user_id", userId)
      .gte("timestamp", sinceStr)
      .order("timestamp", { ascending: false })
      .limit(100);

    const mealIds = (recentMeals || []).map((m: any) => m.id);

    const foodsMap = new Map<string, {
      name: string;
      totalGrams: number;
      totalCal: number;
      totalPro: number;
      totalCarb: number;
      totalFat: number;
      count: number;
      isCustom: boolean;
    }>();

    // 2. Extraire les ingrédients correspondants
    if (mealIds.length > 0) {
      for (let i = 0; i < mealIds.length; i += 50) {
        const chunk = mealIds.slice(i, i + 50);
        const { data: items } = await cloudRepository
          .from("meal_items")
          .select("name, quantity, calories, proteins, carbs, fats")
          .in("meal_id", chunk);

        for (const item of items || []) {
          const rawName = (item.name || "").trim();
          if (!rawName || rawName.length < 2) continue;
          const cleanName = rawName.replace(/\s*\((cuit|cru)\)\s*$/i, "").trim();
          const grams = parseFloat(String(item.quantity || "100").replace(/[^\d.]/g, "")) || 100;
          if (grams <= 0) continue;

          const cal = Number(item.calories) || 0;
          const pro = Number(item.proteins) || 0;
          const carb = Number(item.carbs) || 0;
          const fat = Number(item.fats) || 0;

          const existing = foodsMap.get(cleanName.toLowerCase());
          if (existing) {
            existing.count += 1;
            existing.totalGrams += grams;
            existing.totalCal += cal;
            existing.totalPro += pro;
            existing.totalCarb += carb;
            existing.totalFat += fat;
          } else {
            foodsMap.set(cleanName.toLowerCase(), {
              name: cleanName,
              count: 1,
              totalGrams: grams,
              totalCal: cal,
              totalPro: pro,
              totalCarb: carb,
              totalFat: fat,
              isCustom: false,
            });
          }
        }
      }
    }

    // 3. Ajouter les aliments de la Nutri-Bibliothèque (custom_foods)
    const { data: customFoods } = await cloudRepository
      .from("custom_foods")
      .select("name, serving_size_g, calories_per_100g, proteins_per_100g, carbs_per_100g, fats_per_100g")
      .eq("user_id", userId);

    for (const cf of customFoods || []) {
      const key = (cf.name || "").trim().toLowerCase();
      if (!key) continue;
      const serving = Number(cf.serving_size_g) || 100;
      if (!foodsMap.has(key)) {
        foodsMap.set(key, {
          name: cf.name,
          count: 2, // pondération équivalente favori
          totalGrams: serving,
          totalCal: (Number(cf.calories_per_100g) || 0) * (serving / 100),
          totalPro: (Number(cf.proteins_per_100g) || 0) * (serving / 100),
          totalCarb: (Number(cf.carbs_per_100g) || 0) * (serving / 100),
          totalFat: (Number(cf.fats_per_100g) || 0) * (serving / 100),
          isCustom: true,
        });
      }
    }

    // 4. Normaliser aux 100g
    const candidates: CandidateFood[] = [];
    for (const entry of foodsMap.values()) {
      if (entry.totalGrams <= 0) continue;
      const factor100 = 100 / entry.totalGrams;
      candidates.push({
        name: entry.name,
        typicalGrams: Math.round(entry.totalGrams / entry.count),
        frequency: entry.count,
        isCustom: entry.isCustom,
        caloriesPer100g: Math.round(entry.totalCal * factor100),
        proteinsPer100g: Math.round(entry.totalPro * factor100 * 10) / 10,
        carbsPer100g: Math.round(entry.totalCarb * factor100 * 10) / 10,
        fatsPer100g: Math.round(entry.totalFat * factor100 * 10) / 10,
      });
    }

    return candidates;
  } catch (e) {
    console.warn("loadRecentFoodCandidates failed:", e);
    return [];
  }
}
