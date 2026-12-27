import { beforeEach, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({ platform: "android", run: vi.fn(), query: vi.fn(), from: vi.fn(), prefs: new Map<string, string>() }));
vi.mock("@capacitor/core", () => ({ Capacitor: { getPlatform: () => m.platform } }));
vi.mock("@capacitor/preferences", () => ({ Preferences: {
  get: async ({ key }: any) => ({ value: m.prefs.get(key) ?? null }), set: async ({ key, value }: any) => { m.prefs.set(key, value); },
} }));
vi.mock("./local-db/sqlite-client", () => ({ localDb: { run: m.run, query: m.query } }));
vi.mock("./local-db/cloud-repository", () => ({ cloudRepository: { from: m.from } }));
import { deleteMealFeedback, loadFeedbackItems, loadMealFeedback, saveMealFeedback } from "./mealFeedback";

const feedback = { meal_id: "m1", energy: 4, digestive_comfort: 2, satiety: null, tags: ["gaz" as const], workout_close: true, poor_sleep: false, caffeine: false, recorded_at: "2026-12-27T14:00:00Z" };
beforeEach(() => { vi.clearAllMocks(); m.prefs.clear(); m.platform = "android"; });

it("analyses on Android from SQLite only, without any network read", async () => {
  m.query.mockResolvedValue([{ data_json: JSON.stringify({ meal_id: "m1", name: "Riz" }) }]);
  expect(await loadFeedbackItems("u", [feedback])).toEqual([{ meal_id: "m1", name: "Riz" }]);
  expect(m.from).not.toHaveBeenCalled();
});
it("refuses empty feedback and notes outside 1–5", async () => {
  await expect(saveMealFeedback("u", { ...feedback, energy: null, digestive_comfort: null, tags: [] })).rejects.toThrow("au moins");
  await expect(saveMealFeedback("u", { ...feedback, energy: 6 })).rejects.toThrow("1 à 5");
  expect(m.run).not.toHaveBeenCalled();
});
it("round-trips, replaces and deletes per user in the browser", async () => {
  m.platform = "web";
  await saveMealFeedback("u", feedback);
  await saveMealFeedback("u", { ...feedback, energy: 1 });
  expect(await loadMealFeedback("u")).toEqual([{ ...feedback, energy: 1 }]);
  expect(await loadMealFeedback("other")).toEqual([]);
  await deleteMealFeedback("u", "m1");
  expect(await loadMealFeedback("u")).toEqual([]);
});
