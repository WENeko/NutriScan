import { LocalNotifications, type ActionPerformed } from "@capacitor/local-notifications";
import { loadIntakeReminders, INTAKE_ACTION_TYPE, type IntakeReminder, type IntakeSlot } from "./intakeReminders";
import { localDb } from "./local-db/sqlite-client";
import { withMirrorLock } from "./local-db/shadow-write";
import { enqueueOutbox } from "./local-db/outbox";
import { saveMealWithDualWrite, type MealItemWithMicros } from "./mealPersistenceService";
import { observedNutrient, safeNutrient } from "@/utils/nutrient-value";
import { PER100_FIELD_TO_STDKEY } from "@/utils/nutrients-helpers";

export function intakeMealItem(reminder: IntakeReminder, slot: IntakeSlot, food?: Record<string, any>): MealItemWithMicros {
  const count = safeNutrient(slot.quantity);
  const unit = slot.unit.trim().toLowerCase();
  let weight: number;
  if (unit === "g") weight = count;
  else if (unit === "mg") weight = count / 1000;
  else {
    const serving = observedNutrient(food?.serving_size_g);
    if (food && (!serving || /^(ml|l|µg|mcg)$/.test(unit))) throw new Error("Vérifiez l’unité et le poids de portion dans la bibliothèque avant de valider.");
    weight = count * (serving ?? 0);
  }
  const factor = weight / 100;
  const micros: Record<string, number> = {};
  for (const [field, key] of Object.entries(PER100_FIELD_TO_STDKEY)) {
    const value = observedNutrient(food?.[field]);
    if (value !== undefined) micros[key] = value * factor;
  }
  for (const map of [food?.nutrients_std, food?.nutrients_custom]) {
    for (const [key, raw] of Object.entries(map ?? {})) {
      const value = observedNutrient(raw);
      if (value !== undefined) micros[key] = value * factor;
    }
  }
  return { ...micros, food_name: reminder.name, quantity: weight, unit_count: count, unit_label: slot.unit,
    unit_weight_g: count ? weight / count : 0,
    calories: safeNutrient(food?.calories_per_100g) * factor,
    proteins: safeNutrient(food?.proteins_per_100g) * factor,
    carbs: safeNutrient(food?.carbs_per_100g) * factor,
    fats: safeNutrient(food?.fats_per_100g) * factor };
}

export function intakeOccurrence(notification: ActionPerformed["notification"], slot: IntakeSlot, now: Date): string {
  if (typeof notification.extra?.occurrence === "string") return notification.extra.occurrence;
  const date = new Date(now);
  const [hour, minute] = slot.time.split(":").map(Number);
  date.setHours(hour, minute, 0, 0);
  const weekday = notification.schedule?.on?.weekday;
  if (!weekday) throw new Error("Ce rappel est ancien : actualisez vos rappels avant de valider.");
  date.setDate(date.getDate() - (date.getDay() - (weekday - 1) + 7) % 7);
  if (date > now) date.setDate(date.getDate() - 7);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

async function occurrenceId(key: string): Promise<string> {
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key)));
  hash[6] = (hash[6] & 15) | 80; hash[8] = (hash[8] & 63) | 128;
  const h = Array.from(hash.slice(0, 16), b => b.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/** Android action intents open the app; retained events run once the owner is authenticated. */
export async function handleIntakeAction(userId: string, action: ActionPerformed, now = new Date()): Promise<"confirmed" | "snoozed" | "ignored"> {
  if (!["intake-confirm", "intake-snooze"].includes(action.actionId) || action.notification.extra?.kind !== "intake") return "ignored";
  const n = action.notification;
  if (n.extra?.userId !== userId) throw new Error("Connectez-vous au compte associé à ce rappel.");
  const reminder = (await loadIntakeReminders(userId)).find(r => r.id === n.extra?.reminderId && r.enabled);
  const slot = reminder?.slots.find(s => s.id === n.extra?.slotId);
  if (!reminder || !slot) throw new Error("Ce rappel a été supprimé ou mis en pause.");
  if (n.extra?.name !== reminder.name || n.extra?.quantity !== slot.quantity || n.extra?.unit !== slot.unit || n.extra?.time !== slot.time || n.extra?.foodId !== (reminder.foodId ?? null)) {
    throw new Error("La dose ou le rappel a changé. Vérifiez la prise dans vos rappels avant de l’enregistrer.");
  }
  const occurrence = intakeOccurrence(n, slot, now);
  const id = await occurrenceId(JSON.stringify([userId, reminder.id, slot.id, occurrence]));
  return withMirrorLock(async () => {
    const existing = await localDb.query("SELECT data_json FROM local_cloud_rows WHERE source_table = ? AND user_id = ? AND record_key = ?", ["meals", userId, JSON.stringify([id])]);
    const snoozeId = n.id < 750000 ? n.id + 10000 : n.id;
    if (existing.length) {
      const items = await localDb.query<{ data_json: string }>("SELECT data_json FROM local_cloud_rows WHERE source_table = ? AND user_id = ? AND parent_id = ?", ["meal_items", userId, id]);
      enqueueOutbox({ table: "meals", op: "upsert", payload: [JSON.parse(existing[0].data_json)], filters: [] });
      if (items.length) enqueueOutbox({ table: "meal_items", op: "upsert", payload: items.map(row => JSON.parse(row.data_json)), filters: [] });
      await LocalNotifications.cancel({ notifications: [{ id: snoozeId }] }).catch(() => {});
      window.dispatchEvent(new Event("nutriscan:local-refreshed"));
      return "confirmed";
    }
    if (action.actionId === "intake-snooze") {
      await LocalNotifications.schedule({ notifications: [{ id: snoozeId, title: n.title, body: n.body,
        channelId: "intake-reminders", smallIcon: "ic_stat_reminder", actionTypeId: INTAKE_ACTION_TYPE,
        isExactNotification: false, schedule: { at: new Date(now.getTime() + 15 * 60000), allowWhileIdle: true },
        extra: { ...n.extra, occurrence } }] });
      return "snoozed";
    }
    let food: Record<string, any> | undefined;
    if (reminder.foodId) {
      const rows = await localDb.query<{ data_json: string }>("SELECT data_json FROM local_cloud_rows WHERE source_table = ? AND user_id = ? AND record_key = ?", ["custom_foods", userId, JSON.stringify([reminder.foodId])]);
      if (!rows.length) throw new Error("Le complément lié est indisponible. Vérifiez sa fiche dans la bibliothèque.");
      food = JSON.parse(rows[0].data_json);
    }
    const item = intakeMealItem(reminder, slot, food);
    await saveMealWithDualWrite({ userId, stableId: id, requireLocal: true, mealData: {
      meal_name: `${reminder.name} · ${slot.quantity} ${slot.unit}`, timestamp: now.toISOString(),
      total_calories: item.calories, total_proteins: item.proteins, total_carbs: item.carbs, total_fats: item.fats,
      source: "intake", is_confirmed: true, workout_context_locked: true,
    }, items: [item] });
    await LocalNotifications.cancel({ notifications: [{ id: snoozeId }] }).catch(() => {});
    window.dispatchEvent(new Event("nutriscan:local-refreshed"));
    return "confirmed";
  });
}