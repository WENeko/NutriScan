import { describe, it, expect } from "vitest";
import { proposeCheckin } from "./weekly-checkin";
const cur = { calories: 2400, proteins: 160, carbs: 250, fats: 80 };
describe("proposeCheckin", () => {
  it("baisse via les glucides en sèche, protéines intactes", () => {
    const p = proposeCheckin(cur, 2400, 80, "cut")!; // idéal 2400-440 → borné à -300
    expect(p.calories).toBe(2100); expect(p.proteins).toBe(160); expect(p.fats).toBe(80);
    expect(p.carbs).toBe(Math.round((2100 - 640 - 720) / 4));
  });
  it("aucune proposition sous 50 kcal d'écart", () => { expect(proposeCheckin(cur, 2430, 80, "maintain")).toBeNull(); });
  it("plancher lipides 0,8 g/kg", () => { expect(proposeCheckin({ ...cur, fats: 40 }, 2600, 80, "maintain")!.fats).toBe(64); });
});
