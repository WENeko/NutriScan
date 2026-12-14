import { calculateMealQuality, qualityInputFromMeal, type QualityResult, type UserPreset } from "./metabolic-quality";

export interface IqmSnapshot { v: 1; fp: string; result: QualityResult }
type MealLike = Parameters<typeof qualityInputFromMeal>[0] & { iqm_snapshot?: unknown };

/** Stable fingerprint of every IQM input; any real change produces a new value. */
export function iqmFingerprint(meal: MealLike, items: Record<string, unknown>[], preset: UserPreset): string {
  const rows = items.map((i) => [String(i.id ?? ""), i.calories, i.proteins, i.carbs, i.fats, i.nutrients_std ?? null])
    .sort((a, b) => String(a[0]).localeCompare(String(b[0])));
  return JSON.stringify([preset, meal.total_calories, meal.total_proteins, meal.total_carbs, meal.total_fats, meal.peri_workout ?? "none", rows]);
}

function stored(meal: MealLike): IqmSnapshot | null {
  const s = meal.iqm_snapshot as IqmSnapshot | null | undefined;
  return s && s.v === 1 && typeof s.fp === "string" && s.result ? s : null;
}

/**
 * While ingredients are loading, the stored score is shown as-is (no jump).
 * Once loaded, the stored score is reused when inputs are identical; otherwise
 * it is recomputed and returned as `persist` so the caller can save it.
 */
export function resolveMealQuality(meal: MealLike, items: Record<string, unknown>[], preset: UserPreset, itemsReady: boolean): { result: QualityResult; persist?: IqmSnapshot } {
  const snap = stored(meal);
  if (!itemsReady && snap) return { result: snap.result };
  const result = calculateMealQuality(qualityInputFromMeal(meal, items), preset);
  if (!itemsReady) return { result };
  const fp = iqmFingerprint(meal, items, preset);
  if (snap?.fp === fp) return { result: snap.result };
  return { result, persist: { v: 1, fp, result } };
}
