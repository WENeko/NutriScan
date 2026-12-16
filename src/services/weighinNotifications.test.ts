import { beforeEach, describe, expect, it, vi } from "vitest";
import { syncWeighinNotifications, testWeighinNotification, weighinDates } from "./weighinNotifications";
const mocks = vi.hoisted(() => ({
  platform: vi.fn(() => "android"), pending: vi.fn(), cancel: vi.fn(), permissions: vi.fn(), exact: vi.fn(), channel: vi.fn(), schedule: vi.fn(), query: vi.fn(),
}));
vi.mock("@capacitor/core", () => ({ Capacitor: { getPlatform: mocks.platform }, registerPlugin: () => ({}) }));
vi.mock("@capacitor/local-notifications", () => ({ LocalNotifications: {
  getPending: mocks.pending, cancel: mocks.cancel, checkPermissions: mocks.permissions, checkExactNotificationSetting: mocks.exact,
  createChannel: mocks.channel, schedule: mocks.schedule,
} }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: mocks.query } }));
beforeEach(() => {
  vi.clearAllMocks();
  mocks.platform.mockReturnValue("android");
  mocks.pending.mockResolvedValue({ notifications: [{ id: 730000 }, { id: 730100 }, { id: 42 }] });
  mocks.permissions.mockResolvedValue({ display: "granted" });
  mocks.exact.mockResolvedValue({ exact_alarm: "denied" });
  mocks.schedule.mockResolvedValue({ notifications: [] });
  mocks.query.mockImplementation(() => {
    const q: any = { select: () => q, eq: () => q, order: () => q,
      single: async () => ({ data: { weighin_frequency: "weekly" }, error: null }),
      limit: async () => ({ data: [], error: null }) };
    return q;
  });
});
describe("dates locales de pesée", () => {
  const now = new Date(2026, 11, 8, 7, 0);
  it("programme le quotidien à l'heure et la minute choisies, 60 fois", () => {
    const dates = weighinDates({ weighin_frequency: "daily", weighin_hour: 8, weighin_minute: 35 }, null, now);
    expect(dates).toHaveLength(60);
    expect(dates[0]).toEqual(new Date(2026, 11, 8, 8, 35));
    expect(dates[1]).toEqual(new Date(2026, 11, 9, 8, 35));
  });
  it("ne notifie plus le jour déjà pesé", () => {
    expect(weighinDates({ weighin_frequency: "daily" }, "2026-12-08", now)[0]).toEqual(new Date(2026, 11, 9, 8));
  });
  it("ne reprogramme pas une heure passée", () => {
    expect(weighinDates({ weighin_frequency: "daily" }, null, new Date(2026, 11, 8, 9))[0]).toEqual(new Date(2026, 11, 9, 8));
  });
  it("respecte le jour hebdomadaire choisi", () => {
    const dates = weighinDates({ weighin_frequency: "weekly", weighin_day: 0 }, null, now);
    expect(dates[0]).toEqual(new Date(2026, 11, 13, 8));
    expect(dates.every(d => d.getDay() === 0)).toBe(true);
  });
  it("espace le bimensuel de 14 jours depuis la dernière mesure", () => {
    const dates = weighinDates({ weighin_frequency: "biweekly" }, "2026-12-01", now);
    expect(dates[0]).toEqual(new Date(2026, 11, 15, 8));
    expect(dates[1]).toEqual(new Date(2026, 11, 29, 8));
  });
  it("ne programme rien pour une fréquence désactivée", () => {
    expect(weighinDates({ weighin_frequency: "none" }, null, now)).toEqual([]);
  });
  it("préserve l'heure locale lors du changement d'heure", () => {
    const dates = weighinDates({ weighin_frequency: "daily", weighin_hour: 8, weighin_minute: 20 }, null, new Date(2026, 2, 28, 7));
    expect(dates.slice(0, 3)).toEqual([28, 29, 30].map(day => new Date(2026, 2, day, 8, 20)));
  });
});
describe("planification native", () => {
  it("n'annule que ses rappels, conserve le test et utilise un repli sans alarme précise", async () => {
    await syncWeighinNotifications("test-user");
    expect(mocks.cancel).toHaveBeenCalledWith({ notifications: [{ id: 730000 }] });
    const notifications = mocks.schedule.mock.calls[0][0].notifications;
    expect(notifications).toHaveLength(60);
    expect(notifications[0]).toMatchObject({ isExactNotification: false, schedule: { allowWhileIdle: true } });
  });
  it("annule ses rappels et le test à la déconnexion", async () => {
    await syncWeighinNotifications(null);
    expect(mocks.cancel).toHaveBeenCalledWith({ notifications: [{ id: 730000 }, { id: 730100 }] });
    expect(mocks.schedule).not.toHaveBeenCalled();
  });
  it("conserve les rappels si le chargement des réglages échoue", async () => {
    mocks.query.mockImplementation(() => { throw new Error("hors ligne"); });
    await expect(syncWeighinNotifications("test-user")).rejects.toThrow("hors ligne");
    expect(mocks.cancel).not.toHaveBeenCalled();
  });
  it("ne programme rien sans autorisation", async () => {
    mocks.permissions.mockResolvedValue({ display: "denied" });
    await syncWeighinNotifications("test-user");
    expect(mocks.schedule).not.toHaveBeenCalled();
    await expect(testWeighinNotification()).rejects.toThrow("Autorisez d’abord");
  });
  it("programme le test dans cinq secondes sans demander d'alarme précise", async () => {
    const start = Date.now();
    await testWeighinNotification();
    const n = mocks.schedule.mock.calls[0][0].notifications[0];
    expect(n.id).toBe(730100);
    expect(n.isExactNotification).toBe(false);
    expect(n.schedule.at.getTime()).toBeGreaterThanOrEqual(start + 5000);
  });
  it("ne touche pas aux notifications dans le navigateur", async () => {
    mocks.platform.mockReturnValue("web");
    await syncWeighinNotifications("test-user");
    expect(mocks.query).not.toHaveBeenCalled();
    expect(mocks.pending).not.toHaveBeenCalled();
  });
});
