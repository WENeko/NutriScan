import type { MacroValues } from "./live-budget";

export interface CandidateFood {
  name: string;
  caloriesPer100g: number;
  proteinsPer100g: number;
  carbsPer100g: number;
  fatsPer100g: number;
  typicalGrams: number;
  frequency: number;
  isCustom?: boolean;
}

export interface GapSuggestion {
  food: CandidateFood;
  suggestedGrams: number;
  calories: number;
  proteins: number;
  carbs: number;
  fats: number;
  matchType: "protein" | "calories" | "balanced";
  score: number;
}

const clamp = (val: number, min: number, max: number) => Math.max(min, Math.min(max, val));

export function suggestBudgetFillers(
  candidates: CandidateFood[],
  remaining: MacroValues,
  limit = 3
): GapSuggestion[] {
  // Pas de suggestion si le budget est déjà dépassé ou presque nul (< 40 kcal)
  if (remaining.calories < 40 && remaining.proteins < 6) return [];

  const needProtein = remaining.proteins >= 6;
  const suggestions: GapSuggestion[] = [];

  for (const food of candidates) {
    if (food.caloriesPer100g <= 0) continue;

    let targetGrams = food.typicalGrams || 100;

    if (needProtein && food.proteinsPer100g >= 5) {
      // Calculer les grammes pour couvrir 80% à 100% du manque de protéines
      const neededForProtein = (remaining.proteins / food.proteinsPer100g) * 100;
      targetGrams = neededForProtein;
    } else if (remaining.calories > 0) {
      // Aligner sur les calories restantes
      const neededForCal = (remaining.calories / food.caloriesPer100g) * 100;
      targetGrams = Math.min(targetGrams, neededForCal);
    }

    // Borner à une portion réaliste (entre 20g et 350g, et max 1.8x la portion habituelle)
    const minG = 20;
    const maxG = Math.max(minG, Math.min(350, Math.round((food.typicalGrams || 100) * 1.8)));
    const finalGrams = Math.round(clamp(targetGrams, minG, maxG) / 5) * 5; // arrondi aux 5g

    const factor = finalGrams / 100;
    const cal = Math.round(food.caloriesPer100g * factor);
    const pro = Math.round(food.proteinsPer100g * factor * 10) / 10;
    const carb = Math.round(food.carbsPer100g * factor * 10) / 10;
    const fat = Math.round(food.fatsPer100g * factor * 10) / 10;

    // Ne pas suggérer si cela explose les calories restantes de plus de 15%
    if (cal > remaining.calories + 35) continue;

    // Score de pertinence
    let score = 0;
    let matchType: GapSuggestion["matchType"] = "balanced";

    if (needProtein && pro >= 8) {
      matchType = "protein";
      score += (pro / Math.max(1, remaining.proteins)) * 50;
      // Bonus densité protéique
      score += (food.proteinsPer100g / food.caloriesPer100g) * 100;
    } else {
      matchType = cal >= remaining.calories * 0.7 ? "calories" : "balanced";
      score += (1 - Math.abs(cal - remaining.calories) / Math.max(1, remaining.calories)) * 30;
    }

    // Bonus d'habitude (aliments consommés souvent)
    score += Math.min(25, Math.log2(food.frequency + 1) * 8);

    suggestions.push({
      food,
      suggestedGrams: finalGrams,
      calories: cal,
      proteins: pro,
      carbs: carb,
      fats: fat,
      matchType,
      score,
    });
  }

  // Tri par score décroissant et dédoublonnage
  return suggestions
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}
