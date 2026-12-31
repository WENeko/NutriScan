import { describe, expect, it } from "vitest";
import { computeLiveBudget, formatBudgetMetric, isTodayMealTimestamp } from "./live-budget";

const goals = { calories: 2200, proteins: 160, carbs: 240, fats: 70 };
const consumed = { calories: 1580, proteins: 115, carbs: 175, fats: 52 };
const zero = { calories: 0, proteins: 0, carbs: 0, fats: 0 };

describe("live-budget", () => {
  it("calcule le budget restant avant ajout d'aliments", () => {
    const res = computeLiveBudget(goals, consumed, zero, false);
    expect(res.remaining).toEqual({ calories: 620, proteins: 45, carbs: 65, fats: 18 });
    expect(res.status).toBe("ok");
    expect(res.hasDraft).toBe(false);
  });

  it("déduit dynamiquement le repas en cours de saisie", () => {
    const draft = { calories: 480, proteins: 33, carbs: 47, fats: 14 };
    const res = computeLiveBudget(goals, consumed, draft, true);
    expect(res.remaining).toEqual({ calories: 140, proteins: 12, carbs: 18, fats: 4 });
    expect(res.status).toBe("ok");
    expect(res.hasDraft).toBe(true);
  });

  it("passe en état proche à 50 kcal ou moins de la cible", () => {
    const draft = { calories: 570, proteins: 40, carbs: 60, fats: 15 };
    const res = computeLiveBudget(goals, consumed, draft, true);
    expect(res.remaining.calories).toBe(50);
    expect(res.status).toBe("close");
  });

  it("signale un dépassement et formate le surplus avec +", () => {
    const draft = { calories: 700, proteins: 50, carbs: 70, fats: 25 };
    const res = computeLiveBudget(goals, consumed, draft, true);
    expect(res.remaining.calories).toBe(-80);
    expect(res.status).toBe("over");
    expect(formatBudgetMetric(res.remaining.calories, " kcal")).toBe("+80 kcal");
    expect(formatBudgetMetric(12, "g")).toBe("12g");
  });

  it("filtre correctement la date locale du repas", () => {
    expect(isTodayMealTimestamp("2026-12-31T12:30", "2026-12-31")).toBe(true);
    expect(isTodayMealTimestamp("2026-12-30T20:00", "2026-12-31")).toBe(false);
    expect(isTodayMealTimestamp("", "2026-12-31")).toBe(true);
  });
});