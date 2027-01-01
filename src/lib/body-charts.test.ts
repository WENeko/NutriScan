import { beforeEach, describe, expect, it, vi } from "vitest";
const storage = vi.hoisted(() => new Map<string, string>());
vi.mock("@capacitor/preferences", () => ({ Preferences: {
  get: async ({ key }: { key: string }) => ({ value: storage.get(key) ?? null }),
  set: async ({ key, value }: { key: string; value: string }) => { storage.set(key, value); },
} }));
import { bodyChartsKey, defaultBodyCharts, loadBodyCharts, normalizeBodyCharts, saveBodyCharts } from "./body-charts";
describe("body charts preferences", () => {
  beforeEach(() => storage.clear());
  it("keeps three independent measured metrics by default", () => {
    expect(defaultBodyCharts().map(c => [c.key, c.chart_type, c.hidden])).toEqual([["weight", "line", false], ["bodyFat", "line", false], ["muscleMass", "line", false]]);
  });
  it("preserves order and each display option after a local reload", async () => {
    const defaults = defaultBodyCharts();
    const next = [{ ...defaults[2], chart_type: "bar" as const, hidden: true, color: "#06B6D4", show_dots: false, show_target: false }, defaults[0], defaults[1]];
    await saveBodyCharts("disposable-a", next);
    expect(await loadBodyCharts("disposable-a")).toEqual(next);
  });
  it("isolates preferences by account", async () => {
    await saveBodyCharts("disposable-a", defaultBodyCharts().map(c => ({ ...c, hidden: true })));
    expect(await loadBodyCharts("disposable-b")).toEqual(defaultBodyCharts());
  });
  it("repairs corrupt, unknown and duplicate settings without dropping metrics", async () => {
    expect(normalizeBodyCharts([{ key: "bodyFat", color: "url(invalid)", chart_type: "other" }, { key: "bodyFat" }, { key: "unknown" }]).map(c => c.key)).toEqual(["bodyFat", "weight", "muscleMass"]);
    expect(normalizeBodyCharts([{ key: "bodyFat", color: "invalid" }])[0].color).toBe("#F43F5E");
    storage.set(bodyChartsKey("disposable-a"), "{");
    expect(await loadBodyCharts("disposable-a")).toEqual(defaultBodyCharts());
  });
});
