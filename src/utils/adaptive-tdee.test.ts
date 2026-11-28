import { describe, it, expect } from "vitest";
import { computeAdaptiveTdee } from "./adaptive-tdee";

const iso = (base: string, plus: number) => new Date(Date.parse(base + "T00:00:00Z") + plus * 86400000).toISOString().slice(0, 10);
const intakes = (days: number, kcal: number) => Array.from({ length: days }, (_, i) => ({ date: iso("2026-10-01", i), kcal }));

describe("computeAdaptiveTdee", () => {
  it("weekly weigh-ins: -0.25 kg/week at 2200 kcal gives 2475", () => {
    const w = [0, 7, 14, 21, 28].map((d, i) => ({ date: iso("2026-10-01", d), weightKg: 80 - 0.25 * i }));
    const r = computeAdaptiveTdee(w, intakes(29, 2200), "2026-10-29");
    expect(r.status).toBe("ok");
    if (r.status === "ok") { expect(r.tdee).toBe(2475); expect(r.slopeKgPerWeek).toBe(-0.25); }
  });
  it("daily weigh-ins give the same slope", () => {
    const w = Array.from({ length: 29 }, (_, d) => ({ date: iso("2026-10-01", d), weightKg: 80 - 0.25 * d / 7 }));
    const r = computeAdaptiveTdee(w, intakes(29, 2200), "2026-10-29");
    expect(r.status === "ok" && r.tdee).toBe(2475);
  });
  it("too few weigh-ins stays insufficient", () => {
    const w = [0, 7, 14].map((d) => ({ date: iso("2026-10-01", d), weightKg: 80 }));
    const r = computeAdaptiveTdee(w, intakes(29, 2200), "2026-10-29");
    expect(r.status).toBe("insufficient");
  });
  it("poor meal logging coverage stays insufficient", () => {
    const w = [0, 7, 14, 21, 28].map((d) => ({ date: iso("2026-10-01", d), weightKg: 80 }));
    const r = computeAdaptiveTdee(w, intakes(10, 2200), "2026-10-29");
    expect(r.status).toBe("insufficient");
  });
});
