export interface MacroValues {
  calories: number;
  proteins: number;
  carbs: number;
  fats: number;
}

export type LiveBudgetStatus = "ok" | "close" | "over";

export const CLOSE_CALORIE_THRESHOLD = 50;

export interface LiveBudgetResult {
  remaining: MacroValues;
  status: LiveBudgetStatus;
  hasDraft: boolean;
}

const safe = (n: number): number => (Number.isFinite(n) && n >= 0 ? n : 0);

export function computeLiveBudget(
  goals: MacroValues,
  consumed: MacroValues,
  draft: MacroValues,
  hasDraft: boolean,
): LiveBudgetResult {
  const dCal = hasDraft ? safe(draft.calories) : 0;
  const dPro = hasDraft ? safe(draft.proteins) : 0;
  const dCarb = hasDraft ? safe(draft.carbs) : 0;
  const dFat = hasDraft ? safe(draft.fats) : 0;

  const remaining: MacroValues = {
    calories: Math.round(safe(goals.calories) - safe(consumed.calories) - dCal),
    proteins: Math.round(safe(goals.proteins) - safe(consumed.proteins) - dPro),
    carbs: Math.round(safe(goals.carbs) - safe(consumed.carbs) - dCarb),
    fats: Math.round(safe(goals.fats) - safe(consumed.fats) - dFat),
  };

  const status: LiveBudgetStatus =
    remaining.calories < 0
      ? "over"
      : remaining.calories <= CLOSE_CALORIE_THRESHOLD
        ? "close"
        : "ok";

  return { remaining, status, hasDraft };
}

export function formatBudgetMetric(value: number, unit: string): string {
  const rounded = Math.round(value);
  return rounded < 0 ? `+${Math.abs(rounded)}${unit}` : `${rounded}${unit}`;
}

export function isTodayMealTimestamp(mealTimestamp: string, todayYmd: string): boolean {
  if (!mealTimestamp) return true;
  return mealTimestamp.slice(0, 10) === todayYmd;
}