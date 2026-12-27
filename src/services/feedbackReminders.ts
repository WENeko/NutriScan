import { Capacitor } from "@capacitor/core";
import { Preferences } from "@capacitor/preferences";
import { LocalNotifications } from "@capacitor/local-notifications";
import { loadMealFeedback } from "./mealFeedback";

export const FEEDBACK_REMINDER_CHANGED = "nutriscan:feedback-reminder-changed";
export const FEEDBACK_DELAY_MIN = 90;
const FIRST_ID = 760000;
const END_ID = 770000;
const CHANNEL = "meal-feedback";
const key = (userId: string) => `meal_feedback_reminder:${userId}`;
let queue: Promise<unknown> = Promise.resolve();

export interface ReminderMeal { id: string; timestamp: string; meal_name?: string | null; is_confirmed?: boolean | null; source?: string | null }

/** Off unless the user turned it on. */
export const loadFeedbackReminder = async (userId: string) => (await Preferences.get({ key: key(userId) })).value === "true";
export const storeFeedbackReminder = (userId: string, enabled: boolean) => Preferences.set({ key: key(userId), value: String(enabled) });

export function dueFeedbackReminders(meals: ReminderMeal[], rated: Set<string>, now: Date) {
  return meals
    .filter((m) => m.is_confirmed !== false && m.source !== "intake" && !rated.has(m.id))
    .map((meal) => ({ meal, at: new Date(new Date(meal.timestamp).getTime() + FEEDBACK_DELAY_MIN * 60_000) }))
    .filter(({ at }) => at.getTime() > now.getTime() && at.getTime() - now.getTime() <= 24 * 3_600_000);
}

/** Rebuilds the pending reminders, so an edited, deleted or already rated meal never notifies. */
export function syncFeedbackReminders(userId: string | null, meals: ReminderMeal[], now = () => new Date()): Promise<void> {
  const work = async () => {
    if (Capacitor.getPlatform() !== "android") return;
    const enabled = !!userId && await loadFeedbackReminder(userId) && (await LocalNotifications.checkPermissions()).display === "granted";
    const due = enabled ? dueFeedbackReminders(meals, new Set((await loadMealFeedback(userId!)).map((f) => f.meal_id)), now()) : [];
    const ours = (await LocalNotifications.getPending()).notifications.filter((n) => n.id >= FIRST_ID && n.id < END_ID);
    if (ours.length) await LocalNotifications.cancel({ notifications: ours.map(({ id }) => ({ id })) });
    if (!due.length) return;
    await LocalNotifications.createChannel({ id: CHANNEL, name: "Ressenti après repas", importance: 3, visibility: 0 });
    await LocalNotifications.schedule({ notifications: due.map(({ meal, at }, i) => ({
      id: FIRST_ID + i, title: "Comment vous sentez-vous ?",
      body: `${meal.meal_name?.trim() || "Votre repas"} : notez énergie, digestion et satiété.`,
      channelId: CHANNEL, smallIcon: "ic_stat_reminder", isExactNotification: false,
      schedule: { at, allowWhileIdle: true }, extra: { kind: "meal_feedback", userId, mealId: meal.id },
    })) });
  };
  const result = queue.catch(() => {}).then(work);
  queue = result;
  return result;
}
