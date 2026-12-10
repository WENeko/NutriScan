import { describe, expect, it } from "vitest";
import { DEFAULT_MEAL_TARGETS, buildMealTargets, normalizeMealTargets, weeklyBudgetMarkers } from "./meal-targets";

const goals = { calories: 2000, proteins: 100, carbs: 200, fats: 60 };
const now = new Date(2026, 11, 1, 20);
const meal = (day: number, hour: number, calories: number) => ({ timestamp: new Date(2026, 11, day, hour).toISOString(), total_calories: calories, total_proteins: 20, total_carbs: 30, total_fats: 10 });
describe("meal target preferences and same-day allocation", () => {
  it("is disabled by default and can be enabled", () => {
    expect(normalizeMealTargets(null).enabled).toBe(false);
    expect(normalizeMealTargets({ enabled: true }).enabled).toBe(true);
  });
  it("shows macros by default and allows calories only", () => {
    expect(normalizeMealTargets(null).showMacros).toBe(true);
    expect(normalizeMealTargets({ showMacros: false }).showMacros).toBe(false);
  });
  it("carries unconsumed calories by default to the next meal", () => {
    expect(DEFAULT_MEAL_TARGETS.carryCalories).toBe(true);
    const slots = buildMealTargets(DEFAULT_MEAL_TARGETS, goals, [meal(1, 8, 300), meal(1, 12, 700)], now);
    // 200 kcal restantes du petit-déjeuner réparties au prorata 40/35 :
    expect(Math.round(slots[1].target.calories)).toBe(907); // 800 + 200 * (40/75)
    expect(Math.round(slots[2].target.calories)).toBe(1000); // Déjeuner a consommé 700 sur 907, reste répercuté
    expect(slots[2].target.proteins).toBe(35);
  });
  it("can disable calorie carry", () => {
    const slots = buildMealTargets({ ...DEFAULT_MEAL_TARGETS, carryCalories: false }, goals, [meal(1, 8, 300)], now);
    expect(slots.map(s => s.target.calories)).toEqual([500, 800, 700]);
  });
  it("excludes previous days from carry", () => {
    const slots = buildMealTargets(DEFAULT_MEAL_TARGETS, goals, [meal(30, 8, 900)], new Date(2026, 11, 1, 9));
    expect(slots[0].consumed.calories).toBe(0);
    expect(slots[1].reported).toBe(0);
  });
  it("handles proportional overspend and keeps slots before they end", () => {
    // 600 kcal consommées au petit-déjeuner (base 500) -> surplus de 100 kcal répercuté (-53.3 kcal sur le déjeuner)
    const overspend = buildMealTargets(DEFAULT_MEAL_TARGETS, goals, [meal(1, 8, 600)], now);
    expect(Math.round(overspend[1].reported)).toBe(-53);
    expect(buildMealTargets(DEFAULT_MEAL_TARGETS, goals, [meal(1, 8, 300)], new Date(2026, 11, 1, 10))[1].reported).toBe(0);
  });
  it("uses the supplied cycled daily budget without changing it", () => {
    const cycled = { ...goals, calories: 2400 };
    expect(buildMealTargets({ ...DEFAULT_MEAL_TARGETS, carryCalories: false }, cycled, [], now).map(s => s.target.calories)).toEqual([600, 960, 840]);
    expect(cycled.calories).toBe(2400);
  });
});

import { currentSlotId as cs, validSlots as vs, MEAL_PRESETS as MP } from "./meal-targets";
describe("minute-precise slots", () => {
  const slots = [{ ...MP.three[0] }, { ...MP.three[1], startHour: 12.25 }, { ...MP.three[2] }];
  it("accepts minute starts and picks the active slot", () => {
    expect(vs(slots)).toBe(true);
    expect(cs(slots, new Date(2026, 0, 1, 12, 10))).toBe("breakfast");
    expect(cs(slots, new Date(2026, 0, 1, 12, 15))).toBe("lunch");
  });
});

describe("weekly budget double markers", () => {
  const settings = { ...DEFAULT_MEAL_TARGETS, enabled: true };
  it("keeps the end-of-day marker and interpolates the active slot with carry", () => {
    const markers = weeklyBudgetMarkers(settings, goals, [meal(1, 8, 300)], 6000, new Date(2026, 11, 1, 15));
    expect(Math.round(markers.now)).toBe(4753);
    expect(markers.endOfDay).toBe(6000);
  });
  
  it("does not carry missed calories when disabled", () => {
    expect(weeklyBudgetMarkers({ ...settings, carryCalories: false }, goals, [meal(1, 8, 300)], 6000, new Date(2026, 11, 1, 15)).now).toBe(4900);
  });
  it("uses minute-precise boundaries", () => {
    const slots = settings.slots.map(s => s.id === "lunch" ? { ...s, startHour: 12.25 } : s);
    expect(weeklyBudgetMarkers({ ...settings, slots }, goals, [meal(1, 8, 300)], 6000, new Date(2026, 11, 1, 12, 15)).now).toBe(4300);
  });
  it("uses local elapsed time without meal targets", () => {
    expect(weeklyBudgetMarkers(DEFAULT_MEAL_TARGETS, goals, [], 6000, new Date(2026, 11, 1, 6)).now).toBe(4500);
  });
  it("starts at completed days only and ignores meals from other dates", () => {
    expect(weeklyBudgetMarkers(settings, goals, [meal(30, 8, 900)], 6000, new Date(2026, 11, 1, 0)).now).toBe(4000);
  });
  it("never moves the time marker beyond the end-of-day budget", () => {
    expect(weeklyBudgetMarkers(settings, goals, [meal(1, 8, 3000)], 6000, new Date(2026, 11, 1, 23, 59)).now).toBe(6000);
  });
});
