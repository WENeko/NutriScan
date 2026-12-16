import { Capacitor } from "@capacitor/core";
import { LocalNotifications } from "@capacitor/local-notifications";
import { cloudRepository as supabase } from "@/services/local-db/cloud-repository";

export const REMINDERS_CHANGED = "nutriscan:reminders-changed";
const CHANNEL = "weighin-reminders";
const FIRST_ID = 730000;
const COUNT = 60;
const TEST_ID = 730100;
let queue: Promise<unknown> = Promise.resolve();

export interface ReminderSettings {
  weighin_frequency?: string | null;
  weighin_day?: number | null;
  weighin_hour?: number | null;
  weighin_minute?: number | null;
}

// Local calendar arithmetic preserves the selected wall-clock time across DST.
export function weighinDates(settings: ReminderSettings, lastDate: string | null, now = new Date()): Date[] {
  const frequency = settings.weighin_frequency ?? "weekly";
  if (!["daily", "weekly", "biweekly"].includes(frequency)) return [];
  const hour = Math.min(23, Math.max(0, settings.weighin_hour ?? 8));
  const minute = Math.min(59, Math.max(0, settings.weighin_minute ?? 0));
  const last = lastDate ? new Date(`${lastDate.slice(0, 10)}T00:00:00`) : null;
  const validLast = last && Number.isFinite(last.getTime()) ? last : null;
  const threshold = validLast ? new Date(validLast) : null;
  if (threshold) threshold.setDate(threshold.getDate() + (frequency === "biweekly" ? 14 : 1));
  const dates: Date[] = [];
  let biweeklyAnchor: Date | null = null;
  for (let day = 0; day < 900 && dates.length < COUNT; day++) {
    const at = new Date(now.getFullYear(), now.getMonth(), now.getDate() + day, hour, minute);
    if (at <= now || (threshold && at < threshold)) continue;
    if (frequency === "weekly" && at.getDay() !== (settings.weighin_day ?? 1)) continue;
    if (frequency === "biweekly") {
      if (!biweeklyAnchor) biweeklyAnchor = at;
      else {
        const next = new Date(biweeklyAnchor);
        next.setDate(next.getDate() + 14);
        if (at < next) continue;
        biweeklyAnchor = at;
      }
    }
    dates.push(at);
  }
  return dates;
}

async function createChannel() {
  await LocalNotifications.createChannel({ id: CHANNEL, name: "Rappels de pesée", importance: 4, visibility: 0, vibration: true });
}

export function syncWeighinNotifications(userId: string | null) {
  const work = async () => {
    if (Capacitor.getPlatform() !== "android") return;
    // Read before cancelling so a temporary network failure preserves existing alarms.
    let dates: Date[] = [];
    if (userId) {
      const [profile, body] = await Promise.all([
        supabase.from("profiles").select("weighin_frequency,weighin_day,weighin_hour,weighin_minute,last_weighin_date").eq("user_id", userId).single(),
        supabase.from("body_composition").select("recorded_at").eq("user_id", userId).order("recorded_at", { ascending: false }).limit(1),
      ]);
      if (profile.error) throw profile.error;
      if (body.error) throw body.error;
      const last = [profile.data.last_weighin_date, body.data[0]?.recorded_at].filter(Boolean).sort().pop() ?? null;
      dates = weighinDates(profile.data, last);
    }
    const pending = await LocalNotifications.getPending();
    const ours = pending.notifications.filter(n => (n.id >= FIRST_ID && n.id < FIRST_ID + COUNT) || (!userId && n.id === TEST_ID));
    if (ours.length) await LocalNotifications.cancel({ notifications: ours.map(n => ({ id: n.id })) });
    if (!userId || (await LocalNotifications.checkPermissions()).display !== "granted" || !dates.length) return;
    await createChannel();
    const exact = (await LocalNotifications.checkExactNotificationSetting()).exact_alarm === "granted";
    await LocalNotifications.schedule({ notifications: dates.map((at, i) => ({
      id: FIRST_ID + i, title: "Rappel de pesée", body: "Si vous le souhaitez, prenez un instant pour mettre à jour vos mesures dans NutriScan.",
      channelId: CHANNEL, smallIcon: "ic_stat_reminder", isExactNotification: exact,
      schedule: { at, allowWhileIdle: true }, extra: { kind: "weighin" },
    })) });
  };
  queue = queue.catch(() => {}).then(work);
  return queue;
}

export async function testWeighinNotification() {
  if (Capacitor.getPlatform() !== "android") throw new Error("Disponible dans l’application Android.");
  if ((await LocalNotifications.checkPermissions()).display !== "granted") throw new Error("Autorisez d’abord les notifications.");
  await createChannel();
  await LocalNotifications.schedule({ notifications: [{ id: TEST_ID, title: "Notifications NutriScan", body: "Votre notification de test fonctionne.", channelId: CHANNEL, smallIcon: "ic_stat_reminder", isExactNotification: false, schedule: { at: new Date(Date.now() + 5000), allowWhileIdle: true } }] });
}