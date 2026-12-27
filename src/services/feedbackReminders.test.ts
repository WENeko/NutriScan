import { beforeEach, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({ prefs: new Map<string, string>(), pending: vi.fn(), cancel: vi.fn(), schedule: vi.fn(), channel: vi.fn(), rated: vi.fn() }));
vi.mock("@capacitor/core", () => ({ Capacitor: { getPlatform: () => "android" } }));
vi.mock("@capacitor/preferences", () => ({ Preferences: {
  get: async ({ key }: any) => ({ value: m.prefs.get(key) ?? null }), set: async ({ key, value }: any) => { m.prefs.set(key, value); },
} }));
vi.mock("@capacitor/local-notifications", () => ({ LocalNotifications: {
  getPending: m.pending, cancel: m.cancel, schedule: m.schedule, createChannel: m.channel, checkPermissions: async () => ({ display: "granted" }),
} }));
vi.mock("./mealFeedback", () => ({ loadMealFeedback: m.rated }));
import { storeFeedbackReminder, syncFeedbackReminders } from "./feedbackReminders";

const now = new Date("2026-12-27T12:30:00Z");
const meal = (id: string, timestamp = "2026-12-27T12:00:00Z", over = {}) => ({ id, timestamp, ...over });
beforeEach(() => { vi.clearAllMocks(); m.prefs.clear(); m.pending.mockResolvedValue({ notifications: [] }); m.rated.mockResolvedValue([]); });

it("is off by default", async () => {
  await syncFeedbackReminders("u", [meal("a")], () => now);
  expect(m.schedule).not.toHaveBeenCalled();
});
it("notifies once enabled, 90 minutes after unrated confirmed meals only", async () => {
  await storeFeedbackReminder("u", true);
  m.rated.mockResolvedValue([{ meal_id: "rated" }]);
  await syncFeedbackReminders("u", [meal("a"), meal("rated"), meal("old", "2026-12-27T10:00:00Z"), meal("draft", undefined, { is_confirmed: false }), meal("pill", undefined, { source: "intake" })], () => now);
  const sent = m.schedule.mock.calls[0][0].notifications;
  expect(sent.map((n: any) => n.extra.mealId)).toEqual(["a"]);
  expect(sent[0].schedule.at).toEqual(new Date("2026-12-27T13:30:00Z"));
});
it("cancels only its own reminders when turned off", async () => {
  m.pending.mockResolvedValue({ notifications: [{ id: 740000 }, { id: 750000 }, { id: 760000 }] });
  await syncFeedbackReminders("u", [meal("a")], () => now);
  expect(m.cancel).toHaveBeenCalledWith({ notifications: [{ id: 760000 }] });
});
