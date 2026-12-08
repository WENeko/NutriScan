export interface MealSlot { id: string; label: string; percent: number; startHour: number }
export interface MealTargetSettings { enabled: boolean; showMacros: boolean; carryCalories: boolean; slots: MealSlot[] }
export const MEAL_PRESETS: Record<string, MealSlot[]> = {
  three: [{ id: "breakfast", label: "Petit-déjeuner", percent: 25, startHour: 0 }, { id: "lunch", label: "Déjeuner", percent: 40, startHour: 11 }, { id: "dinner", label: "Dîner", percent: 35, startHour: 19 }],
  four: [{ id: "breakfast", label: "Petit-déjeuner", percent: 25, startHour: 0 }, { id: "lunch", label: "Déjeuner", percent: 35, startHour: 11 }, { id: "snack", label: "Collation", percent: 10, startHour: 16 }, { id: "dinner", label: "Dîner", percent: 30, startHour: 19 }],
  two: [{ id: "lunch", label: "Déjeuner", percent: 50, startHour: 0 }, { id: "dinner", label: "Dîner", percent: 50, startHour: 19 }],
};
export const DEFAULT_MEAL_TARGETS: MealTargetSettings = { enabled: false, showMacros: true, carryCalories: true, slots: MEAL_PRESETS.three };
export function validSlots(slots: MealSlot[]): boolean {
  return slots.length >= 2 && slots.length <= 6 && new Set(slots.map(s => s.id)).size === slots.length && slots.every((s, i) => typeof s.label === "string" && s.label.trim().length > 0 && Number.isFinite(s.percent) && s.percent >= 0 && s.percent <= 100 && Number.isFinite(s.startHour) && s.startHour >= 0 && s.startHour < 24 && (i === 0 ? s.startHour === 0 : s.startHour > slots[i - 1].startHour)) && Math.abs(slots.reduce((sum, s) => sum + s.percent, 0) - 100) < 0.001;
}
export function normalizeMealTargets(value: unknown): MealTargetSettings {
  if (!value || typeof value !== "object") return DEFAULT_MEAL_TARGETS;
  const v = value as Partial<MealTargetSettings>;
  return { enabled: v.enabled === true, showMacros: v.showMacros !== false, carryCalories: v.carryCalories !== false, slots: Array.isArray(v.slots) && v.slots.every(s => s && typeof s === "object") && validSlots(v.slots) ? v.slots : DEFAULT_MEAL_TARGETS.slots };
}
export interface MealTargetTotals { calories: number; proteins: number; carbs: number; fats: number }
export interface TargetMeal { timestamp: string; total_calories: number; total_proteins: number; total_carbs: number; total_fats: number }
/** Local clock as fractional hours, so slot starts can carry minutes (6.5 = 06:30). */
export const hourOf = (d: Date) => d.getHours() + d.getMinutes() / 60;
export const currentSlotId = (slots: MealSlot[], now = new Date()) => [...slots].reverse().find(s => hourOf(now) >= s.startHour)?.id;
const numeric = (n: number) => Number.isFinite(n) ? Math.max(0, n) : 0;
export function buildMealTargets<T extends TargetMeal>(settings: MealTargetSettings, goals: MealTargetTotals, meals: T[], now = new Date()) {
  const dailyKcal = numeric(goals.calories);
  const nowH = hourOf(now);
  const slotsData = settings.slots.map((slot, index) => {
    const next = settings.slots[index + 1];
    const entries = meals.filter(meal => { const d = new Date(meal.timestamp); return d.toDateString() === now.toDateString() && hourOf(d) >= slot.startHour && hourOf(d) < (next?.startHour ?? 24); });
    const consumed = entries.reduce((sum, m) => ({ calories: sum.calories + numeric(m.total_calories), proteins: sum.proteins + numeric(m.total_proteins), carbs: sum.carbs + numeric(m.total_carbs), fats: sum.fats + numeric(m.total_fats) }), { calories: 0, proteins: 0, carbs: 0, fats: 0 });
    const baseKcal = dailyKcal * slot.percent / 100;
    return { ...slot, meals: entries, consumed, baseKcal, targetKcal: baseKcal };
  });

  if (settings.carryCalories) {
    for (let i = 0; i < slotsData.length - 1; i++) {
      const next = slotsData[i + 1];
      if (nowH >= next.startHour) {
        const delta = slotsData[i].targetKcal - slotsData[i].consumed.calories;
        const remPct = slotsData.slice(i + 1).reduce((sum, s) => sum + s.percent, 0);
        if (remPct > 0) {
          for (let j = i + 1; j < slotsData.length; j++) {
            slotsData[j].targetKcal = Math.max(0, slotsData[j].targetKcal + delta * (slotsData[j].percent / remPct));
          }
        }
      }
    }
  }

  return slotsData.map(slot => ({
    id: slot.id, label: slot.label, percent: slot.percent, startHour: slot.startHour,
    meals: slot.meals, consumed: slot.consumed,
    reported: settings.carryCalories ? slot.targetKcal - slot.baseKcal : 0,
    target: {
      calories: slot.targetKcal,
      proteins: numeric(goals.proteins) * slot.percent / 100,
      carbs: numeric(goals.carbs) * slot.percent / 100,
      fats: numeric(goals.fats) * slot.percent / 100,
    },
  }));
}


/** Weekly markers keep the dated weekly plan intact; only today's pace is interpolated. */
export function weeklyBudgetMarkers(settings: MealTargetSettings, goals: MealTargetTotals, meals: TargetMeal[], endOfDay: number, now = new Date()) {
  const daily = numeric(goals.calories);
  const completedDays = Math.max(0, endOfDay - daily);
  let expectedToday = daily * hourOf(now) / 24;
  if (settings.enabled) {
    const targets = buildMealTargets(settings, goals, meals, now);
    const index = targets.findIndex(slot => slot.id === currentSlotId(settings.slots, now));
    const active = targets[index];
    if (active) {
      const past = targets.slice(0, index).reduce((sum, slot) => sum + (settings.carryCalories ? slot.consumed.calories : daily * slot.percent / 100), 0);
      const endHour = targets[index + 1]?.startHour ?? 24;
      const fraction = Math.max(0, Math.min(1, (hourOf(now) - active.startHour) / (endHour - active.startHour)));
      expectedToday = past + active.target.calories * fraction;
    }
  }
  return { now: completedDays + Math.min(daily, Math.max(0, expectedToday)), endOfDay };
}
