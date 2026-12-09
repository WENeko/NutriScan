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

export type TargetStatus = { kind: "missing" | "progress" | "reached"; metric: "fat" | "muscle"; remaining?: number } | null;
/** Compare la phase à sa cible corporelle (sèche → masse grasse %, prise de muscle → masse musculaire kg). */
export function targetStatus(goalType: string, targets: { fat?: number | null; muscle?: number | null }, latest: { fat?: number | null; muscle?: number | null }): TargetStatus {
  const metric = goalType === "cut" ? "fat" : goalType === "bulk" ? "muscle" : null;
  if (!metric) return null;
  const target = targets[metric];
  if (!(Number(target) > 0)) return { kind: "missing", metric };
  const cur = latest[metric];
  if (!(Number(cur) > 0)) return null;
  const remaining = metric === "fat" ? cur! - target! : target! - cur!;
  return remaining <= 0 ? { kind: "reached", metric } : { kind: "progress", metric, remaining: Math.round(remaining * 10) / 10 };
}

export interface SportArbitration {
  avgS1: number;
  avgS2: number;
  deltaKcal: number;
  hasGap: boolean;
}

/**
 * Détecte si un écart significatif d'activité sportive (≥ 50 kcal/j)
 * a eu lieu entre la semaine passée (S-1) et la semaine précédente (S-2).
 */
export function detectSportArbitration(avgS1: number, avgS2: number): SportArbitration {
  const deltaKcal = Math.round(avgS1 - avgS2);
  return {
    avgS1: Math.round(avgS1),
    avgS2: Math.round(avgS2),
    deltaKcal,
    hasGap: Math.abs(deltaKcal) >= 50 && (avgS1 > 0 || avgS2 > 0),
  };
}
