import { beforeEach, describe, expect, it, vi } from "vitest";
import { webcrypto } from "node:crypto";
import { confirmIntake, handleIntakeAction, intakeMealItem, intakeOccurrence, loadDayIntakes } from "./intakeActions";
import { intakeNotifications, syncIntakeNotifications, type IntakeReminder } from "./intakeReminders";

const m = vi.hoisted(() => ({ query: vi.fn(), batch: vi.fn(), save: vi.fn(), schedule: vi.fn(), cancel: vi.fn(), enqueue: vi.fn(), register: vi.fn(), pending: vi.fn() }));
vi.mock("@capacitor/core", () => ({ Capacitor: { getPlatform: () => "android" } }));
vi.mock("./local-db/sqlite-client", () => ({ localDb: { query: m.query, batch: m.batch } }));
vi.mock("./local-db/shadow-write", () => {
  let queue = Promise.resolve();
  return {
    withMirrorLock: (work: any) => { const next = queue.then(work); queue = next.catch(() => {}); return next; },
    mirrorRows: vi.fn(),
  };
});
vi.mock("./local-db/outbox", () => ({ enqueueOutbox: m.enqueue }));
vi.mock("./mealPersistenceService", () => ({ saveMealWithDualWrite: m.save }));
vi.mock("@capacitor/local-notifications", () => ({ LocalNotifications: {
  schedule: m.schedule, cancel: m.cancel, registerActionTypes: m.register, getPending: m.pending,
  checkPermissions: async () => ({ display: "granted" }), checkExactNotificationSetting: async () => ({ exact_alarm: "denied" }), createChannel: vi.fn(),
} }));
const reminder: IntakeReminder = { id: "r1", name: "Magnésium", enabled: true, days: [5], slots: [{ id: "s1", time: "08:00", quantity: "2", unit: "gélule(s)" }], note: "" };
const now = new Date(2026, 11, 25, 9);
const notification = () => intakeNotifications([reminder], false, "test-user")[0];
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("crypto", webcrypto);
  m.schedule.mockResolvedValue({}); m.cancel.mockResolvedValue({}); m.save.mockResolvedValue({});
  m.pending.mockResolvedValue({ notifications: [] });
  m.query.mockImplementation(async (_sql, params) => params[0] === "intake_reminders" ? [{ data_json: JSON.stringify(reminder) }] : []);
});
describe("prise depuis une notification", () => {
  it("enregistre le médicament sans fiche à zéro calorie avec sa dose et l’heure réelle", async () => {
    expect(await handleIntakeAction("test-user", { actionId: "intake-confirm", notification: notification() }, now)).toBe("confirmed");
    expect(m.save).toHaveBeenCalledWith(expect.objectContaining({ requireLocal: true, stableId: expect.stringMatching(/^[a-f0-9-]{36}$/), mealData: expect.objectContaining({ timestamp: now.toISOString(), total_calories: 0, is_confirmed: true }), items: [expect.objectContaining({ unit_count: 2, unit_label: "gélule(s)", calories: 0 })] }));
  });
  it("reporte exactement de quinze minutes sans créer de repas ni de récurrence", async () => {
    await handleIntakeAction("test-user", { actionId: "intake-snooze", notification: notification() }, now);
    const n = m.schedule.mock.calls[0][0].notifications[0];
    expect(n.schedule.at.getTime()).toBe(now.getTime() + 900000);
    expect(n.schedule.repeats).toBeUndefined(); expect(n.id).toBe(750000);
    expect(n.extra.occurrence).toBe("2026-12-25"); expect(n.actionTypeId).toBe("intake-actions");
    expect(m.save).not.toHaveBeenCalled(); expect(m.cancel).not.toHaveBeenCalled();
  });
  it("réutilise l’identité de la prise après report et passage à minuit", async () => {
    await handleIntakeAction("test-user", { actionId: "intake-confirm", notification: notification() }, now);
    const id = m.save.mock.calls[0][0].stableId;
    await handleIntakeAction("test-user", { actionId: "intake-confirm", notification: { ...notification(), extra: { ...notification().extra, occurrence: "2026-12-25" } } }, new Date(2026, 11, 26, 0, 5));
    expect(m.save.mock.calls[1][0].stableId).toBe(id);
  });
  it("ne recrée pas un repas déjà enregistré et rétablit sa réplication", async () => {
    m.query.mockImplementation(async (_sql, p) => p[0] === "intake_reminders" ? [{ data_json: JSON.stringify(reminder) }] : p[0] === "meals" ? [{ data_json: '{"id":"existing"}' }] : []);
    expect(await handleIntakeAction("test-user", { actionId: "intake-confirm", notification: notification() }, now)).toBe("confirmed");
    expect(m.save).not.toHaveBeenCalled(); expect(m.enqueue).toHaveBeenCalledWith(expect.objectContaining({ op: "upsert" }));
  });
  it("sérialise deux validations simultanées pour ne créer qu’une prise", async () => {
    let stored: string | undefined;
    m.save.mockImplementationOnce(async p => { stored = JSON.stringify({ id: p.stableId }); });
    m.query.mockImplementation(async (_sql, p) => p[0] === "intake_reminders" ? [{ data_json: JSON.stringify(reminder) }] : p[0] === "meals" && stored ? [{ data_json: stored }] : []);
    const action = { actionId: "intake-confirm", notification: notification() };
    await Promise.all([handleIntakeAction("test-user", action, now), handleIntakeAction("test-user", action, now)]);
    expect(m.save).toHaveBeenCalledTimes(1);
  });
  it("rejette un autre compte", async () => {
    await expect(handleIntakeAction("other-user", { actionId: "intake-confirm", notification: notification() }, now)).rejects.toThrow("compte");
    expect(m.save).not.toHaveBeenCalled();
  });
  it("ignore un simple tap et les autres notifications", async () => {
    expect(await handleIntakeAction("test-user", { actionId: "tap", notification: notification() }, now)).toBe("ignored");
    expect(m.query).not.toHaveBeenCalled();
  });
  it("refuse une fiche liée absente plutôt que d’inventer des apports", async () => {
    m.query.mockImplementation(async (_sql, p) => p[0] === "intake_reminders" ? [{ data_json: JSON.stringify({ ...reminder, foodId: "f1" }) }] : []);
    await expect(handleIntakeAction("test-user", { actionId: "intake-confirm", notification: { ...notification(), extra: { ...notification().extra, foodId: "f1" } } }, now)).rejects.toThrow("indisponible");
    expect(m.save).not.toHaveBeenCalled();
  });
  it("refuse de journaliser une dose modifiée après l’affichage de la notification", async () => {
    m.query.mockResolvedValue([{ data_json: JSON.stringify({ ...reminder, slots: [{ ...reminder.slots[0], quantity: "3" }] }) }]);
    await expect(handleIntakeAction("test-user", { actionId: "intake-confirm", notification: notification() }, now)).rejects.toThrow("dose");
    expect(m.save).not.toHaveBeenCalled();
  });
  it("ne confirme pas un échec d’écriture locale", async () => {
    m.save.mockRejectedValueOnce(new Error("SQLite indisponible"));
    await expect(handleIntakeAction("test-user", { actionId: "intake-confirm", notification: notification() }, now)).rejects.toThrow("SQLite");
    expect(m.cancel).not.toHaveBeenCalled();
  });
  it("résout une notification tardive sur sa date locale prévue", () => {
    expect(intakeOccurrence(notification(), reminder.slots[0], new Date(2026, 11, 26, 0, 5))).toBe("2026-12-25");
  });
});
describe("apports de la bibliothèque", () => {
  it("applique deux unités aux apports par 100 g, sans créer les micros absents", () => {
    const item = intakeMealItem(reminder, reminder.slots[0], { serving_size_g: 1.5, calories_per_100g: "200", nutrients_std: { magnesium_mg: 10000, sodium_mg: 0 } });
    expect(item.quantity).toBe(3); expect(item.calories).toBe(6); expect(item.magnesium_mg).toBe(300); expect(item.sodium_mg).toBe(0); expect(item.iron_mg).toBeUndefined();
  });
  it("accepte les décimales françaises et les doses en mg", () => {
    const item = intakeMealItem(reminder, { ...reminder.slots[0], quantity: "1,5", unit: "mg" }, { nutrients_std: { magnesium_mg: 100000 } });
    expect(item.quantity).toBe(.0015); expect(item.magnesium_mg).toBeCloseTo(1.5);
  });
  it("ne suppose pas une densité pour les ml ni un poids de gélule absent", () => {
    expect(() => intakeMealItem(reminder, { ...reminder.slots[0], unit: "ml" }, { serving_size_g: 1 })).toThrow("unité");
    expect(() => intakeMealItem(reminder, reminder.slots[0], {})).toThrow("unité");
  });
});
describe("notifications récurrentes", () => {
  it("enregistre les deux boutons et l’identité du compte", async () => {
    await syncIntakeNotifications("test-user");
    expect(m.register.mock.calls[0][0].types[0].actions.map((a: any) => a.title)).toEqual(["Valider la prise", "Reporter 15 min"]);
    expect(m.schedule.mock.calls[0][0].notifications[0].extra.userId).toBe("test-user");
  });
  it("conserve le report au retour dans l’app et l’annule à la déconnexion", async () => {
    m.pending.mockResolvedValue({ notifications: [{ id: 750000, extra: { reminderId: "r1" } }] });
    await syncIntakeNotifications("test-user"); expect(m.cancel).not.toHaveBeenCalled();
    await syncIntakeNotifications(null); expect(m.cancel).toHaveBeenCalledWith({ notifications: [{ id: 750000 }] });
  });
});describe("prise depuis le pilulier", () => {
  it("ne propose que les prises actives du jour, triées par heure", async () => {
    const more = [{ ...reminder, slots: [{ ...reminder.slots[0], id: "s2", time: "20:00" }, reminder.slots[0]] }, { ...reminder, id: "off", enabled: false }];
    m.query.mockImplementation(async (_sql, p) => p[0] === "intake_reminders" ? more.map(r => ({ data_json: JSON.stringify(r) })) : []);
    expect((await loadDayIntakes("test-user", "2026-12-25")).map(i => i.slot.time)).toEqual(["08:00", "20:00"]);
    expect(await loadDayIntakes("test-user", "2026-12-26")).toEqual([]);
  });
  it("partage l’identité de la notification pour ne jamais compter la dose deux fois", async () => {
    const [intake] = await loadDayIntakes("test-user", "2026-12-25");
    await confirmIntake("test-user", intake, now);
    await handleIntakeAction("test-user", { actionId: "intake-confirm", notification: notification() }, now);
    expect(m.save.mock.calls[0][0].stableId).toBe(m.save.mock.calls[1][0].stableId);
    m.save.mockClear();
    m.query.mockImplementation(async (_sql, p) => p[0] === "meals" ? [{ data_json: "{}" }] : []);
    await confirmIntake("test-user", intake, now);
    expect(m.save).not.toHaveBeenCalled();
  });
});
