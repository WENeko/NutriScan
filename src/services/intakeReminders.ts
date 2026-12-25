import { Capacitor } from "@capacitor/core";
import { Preferences } from "@capacitor/preferences";
import { LocalNotifications, type LocalNotificationSchema } from "@capacitor/local-notifications";
import { localDb } from "./local-db/sqlite-client";

export const INTAKE_CHANGED = "nutriscan:intake-reminders-changed";
const SOURCE = "intake_reminders";
const FIRST_ID = 740000;
const END_ID = 750000;
const CHANNEL = "intake-reminders";
export const INTAKE_ACTION_TYPE = "intake-actions";
let queue: Promise<unknown> = Promise.resolve();
export interface IntakeSlot { id: string; time: string; quantity: string; unit: string }
export interface IntakeReminder {
  id: string; name: string; enabled: boolean; days: number[]; slots: IntakeSlot[]; note: string; foodId?: string;
}

export function validateIntake(reminder: IntakeReminder) {
  if (!reminder.name.trim()) throw new Error("Indiquez le nom du complément ou médicament.");
  if (!reminder.days.length || reminder.days.some(d => !Number.isInteger(d) || d < 0 || d > 6)) throw new Error("Choisissez au moins un jour.");
  if (!reminder.slots.length || reminder.slots.length > 12) throw new Error("Ajoutez de 1 à 12 horaires.");
  const times = new Set<string>();
  for (const slot of reminder.slots) {
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(slot.time)) throw new Error("Vérifiez chaque horaire.");
    const quantity = Number(slot.quantity.replace(",", "."));
    if (!Number.isFinite(quantity) || quantity <= 0 || !slot.unit.trim()) throw new Error("Chaque horaire nécessite une quantité positive et une unité.");
    if (times.has(slot.time)) throw new Error("Deux prises ne peuvent pas avoir le même horaire.");
    times.add(slot.time);
  }
}

export async function loadIntakeReminders(userId: string): Promise<IntakeReminder[]> {
  let data: IntakeReminder[];
  if (Capacitor.getPlatform() === "android") {
    const rows = await localDb.query<{ data_json: string }>("SELECT data_json FROM local_cloud_rows WHERE source_table = ? AND user_id = ?", [SOURCE, userId]);
    data = rows.map(row => JSON.parse(row.data_json));
  } else {
    const { value } = await Preferences.get({ key: `${SOURCE}:${userId}` });
    data = value ? JSON.parse(value) : [];
  }
  data.forEach(validateIntake);
  return data;
}

export async function storeIntakeReminders(userId: string, reminders: IntakeReminder[]) {
  if (reminders.length > 30) throw new Error("Maximum : 30 compléments ou médicaments.");
  reminders.forEach(validateIntake);
  if (Capacitor.getPlatform() === "android") {
    await localDb.batch([
      { sql: "DELETE FROM local_cloud_rows WHERE source_table = ? AND user_id = ?", values: [SOURCE, userId] },
      ...reminders.map(r => ({ sql: "INSERT INTO local_cloud_rows (source_table, record_key, user_id, data_json) VALUES (?, ?, ?, ?)", values: [SOURCE, JSON.stringify([userId, r.id]), userId, JSON.stringify(r)] })),
    ]);
  } else await Preferences.set({ key: `${SOURCE}:${userId}`, value: JSON.stringify(reminders) });
}

// Weekday schedules use the device calendar, not UTC or fixed 24-hour intervals.
export function intakeNotifications(reminders: IntakeReminder[], exact: boolean, userId?: string): LocalNotificationSchema[] {
  const notifications: LocalNotificationSchema[] = [];
  for (const reminder of reminders.filter(r => r.enabled)) {
    validateIntake(reminder);
    for (const slot of reminder.slots) for (const day of new Set(reminder.days)) {
      const [hour, minute] = slot.time.split(":").map(Number);
      notifications.push({
        id: FIRST_ID + notifications.length, title: `Prise : ${reminder.name}`,
        body: `${slot.quantity} ${slot.unit}${reminder.note.trim() ? ` · ${reminder.note.trim()}` : ""}`,
        channelId: CHANNEL, smallIcon: "ic_stat_reminder", isExactNotification: exact,
        actionTypeId: INTAKE_ACTION_TYPE,
        schedule: { on: { weekday: day + 1, hour, minute, second: 0 }, repeats: true, allowWhileIdle: true },
        extra: { kind: "intake", userId, reminderId: reminder.id, slotId: slot.id,
          name: reminder.name, quantity: slot.quantity, unit: slot.unit, time: slot.time, foodId: reminder.foodId ?? null },
      });
    }
  }
  if (notifications.length >= END_ID - FIRST_ID) throw new Error("Trop de rappels.");
  return notifications;
}

export function syncIntakeNotifications(userId: string | null): Promise<void> {
  const work = async () => {
    if (Capacitor.getPlatform() !== "android") return;
    // A failed read must not destroy existing schedules.
    const reminders = userId ? await loadIntakeReminders(userId) : [];
    const granted = (await LocalNotifications.checkPermissions()).display === "granted";
    const exact = granted && (await LocalNotifications.checkExactNotificationSetting()).exact_alarm === "granted";
    const notifications = granted ? intakeNotifications(reminders, exact, userId) : [];
    const pending = await LocalNotifications.getPending();
    const ours = pending.notifications.filter(n => n.id >= FIRST_ID && n.id < END_ID || n.id >= END_ID && n.id < 760000 && (!userId || !reminders.some(r => r.enabled && r.id === n.extra?.reminderId)));
    if (ours.length) await LocalNotifications.cancel({ notifications: ours.map(n => ({ id: n.id })) });
    if (!notifications.length) return;
    await LocalNotifications.createChannel({ id: CHANNEL, name: "Rappels de prises", importance: 4, visibility: 0, vibration: true });
    await LocalNotifications.registerActionTypes({ types: [{ id: INTAKE_ACTION_TYPE, actions: [
      { id: "intake-confirm", title: "Valider la prise" },
      { id: "intake-snooze", title: "Reporter 15 min" },
    ] }] });
    await LocalNotifications.schedule({ notifications });
  };
  const result = queue.catch(() => {}).then(work);
  queue = result;
  return result;
}

export async function requestIntakePermission(): Promise<boolean> {
  if (Capacitor.getPlatform() !== "android") return false;
  const current = await LocalNotifications.checkPermissions();
  return (current.display === "granted" ? current : await LocalNotifications.requestPermissions()).display === "granted";
}