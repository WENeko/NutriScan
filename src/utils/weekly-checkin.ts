/**
 * Check-in hebdomadaire : propose des cibles à partir du TDEE constaté.
 * Protéines inchangées, lipides ≥ 0,8 g/kg, les glucides absorbent l'écart.
 * Fonction pure : ne modifie rien, l'utilisateur accepte ou ignore.
 */
export interface Macros { calories: number; proteins: number; carbs: number; fats: number }
export const WEEKLY_RATE: Record<string, number> = { cut: -0.005, maintain: 0, bulk: 0.0025 };
export const MIN_CHANGE_KCAL = 50;
export const MAX_CHANGE_KCAL = 300;

export function proposeCheckin(current: Macros, tdee: number, weightKg: number, goalType: string): Macros | null {
  if (!(tdee > 0) || !(weightKg > 0) || !(current?.calories > 0)) return null;
  const rate = WEEKLY_RATE[goalType] ?? 0;
  const ideal = tdee + (rate * weightKg * 7700) / 7;
  const delta = Math.max(-MAX_CHANGE_KCAL, Math.min(MAX_CHANGE_KCAL, ideal - current.calories));
  if (Math.abs(delta) < MIN_CHANGE_KCAL) return null;
  const calories = Math.round(current.calories + delta);
  const proteins = Math.round(current.proteins);
  const fats = Math.round(Math.max(current.fats, 0.8 * weightKg));
  const carbs = Math.max(0, Math.round((calories - proteins * 4 - fats * 9) / 4));
  return { calories, proteins, carbs, fats };
}
