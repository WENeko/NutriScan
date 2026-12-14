import { describe, it, expect } from "vitest";
import { resolveMealQuality } from "./iqm-snapshot";

const meal = { total_calories: 500, total_proteins: 30, total_carbs: 50, total_fats: 15, peri_workout: "none" };
const items = [{ id: "a", meal_id: "m", calories: 500, proteins: 30, carbs: 50, fats: 15, nutrients_std: { fiber: 6, sugar: 5 } }];

describe("IQM snapshot", () => {
  it("shows the stored score while ingredients load instead of a partial recompute", () => {
    const first = resolveMealQuality(meal, items, "hypertrophy", true);
    const loading = resolveMealQuality({ ...meal, iqm_snapshot: first.persist }, [], "hypertrophy", false);
    expect(loading.result).toEqual(first.persist!.result);
    expect(loading.persist).toBeUndefined();
  });
  it("reuses the stored score when inputs are unchanged", () => {
    const first = resolveMealQuality(meal, items, "hypertrophy", true);
    const again = resolveMealQuality({ ...meal, iqm_snapshot: first.persist }, items, "hypertrophy", true);
    expect(again.persist).toBeUndefined();
  });
  it("recomputes and asks to save when an ingredient changes", () => {
    const first = resolveMealQuality(meal, items, "hypertrophy", true);
    const changed = resolveMealQuality({ ...meal, iqm_snapshot: first.persist }, [{ ...items[0], nutrients_std: { fiber: 1, sugar: 30 } }], "hypertrophy", true);
    expect(changed.persist?.fp).not.toBe(first.persist!.fp);
  });
});
