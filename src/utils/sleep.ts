import { format } from "date-fns";

export interface SleepSample {
  startDate: string; endDate: string; sourceId?: string; sourceName?: string;
  stages?: { startDate: string; endDate: string; stage: string }[];
}
/** One night, filed under the local date of waking. Unknown phases stay null. */
export interface SleepNight {
  date: string; duration_minutes: number;
  deep_sleep_minutes: number | null; rem_sleep_minutes: number | null; source: string;
}

export const RECOMMENDED_MINUTES = 7 * 60;
export const SHORT_NIGHT_MINUTES = 6 * 60;
/** Same evidence threshold as meal feedback: fewer days would show noise as a pattern. */
export const MIN_COMPARED_DAYS = 5;
const LONG_NIGHT_MINUTES = 9 * 60;
const MIN_NIGHT_MINUTES = 3 * 60;
const MAX_GAP_MS = 3 * 3_600_000;
const ms = (iso: string) => new Date(iso).getTime();
const ASLEEP = ["asleep", "light", "deep", "rem"];

interface Block { start: number; end: number; asleep: number; deep: number; rem: number; phased: boolean }

function toBlock(s: SleepSample): Block | null {
  const start = ms(s.startDate), end = ms(s.endDate);
  if (!(end > start)) return null;
  const total = (wanted: string[]) => (s.stages ?? []).filter((p) => wanted.includes(p.stage))
    .reduce((sum, p) => sum + Math.max(0, ms(p.endDate) - ms(p.startDate) || 0), 0);
  return {
    start, end, deep: total(["deep"]), rem: total(["rem"]),
    asleep: total(ASLEEP) || Math.max(0, end - start - total(["awake"])),
    phased: total(["light", "deep", "rem"]) > 0,
  };
}

/** Main sleep block per waking date: interrupted sleep is joined, naps are left out, and
 *  two apps recording the same night are never added together. */
export function nightsFromSamples(samples: SleepSample[]): SleepNight[] {
  const bySource = new Map<string, Block[]>();
  for (const s of samples) {
    const block = toBlock(s);
    const source = s.sourceId || s.sourceName || "health_connect";
    if (block) bySource.set(source, [...(bySource.get(source) ?? []), block]);
  }
  const best = new Map<string, { night: SleepNight; phased: boolean }>();
  for (const [source, blocks] of bySource) {
    const groups: Block[][] = [];
    for (const b of blocks.sort((a, z) => a.start - z.start || z.end - a.end)) {
      const group = groups[groups.length - 1];
      const last = group?.[group.length - 1];
      if (last && b.start < last.end) { if (b.asleep > last.asleep) group[group.length - 1] = b; }
      else if (last && b.start - last.end <= MAX_GAP_MS) group.push(b);
      else groups.push([b]);
    }
    for (const group of groups) {
      const minutes = (key: "asleep" | "deep" | "rem") => Math.round(group.reduce((sum, b) => sum + b[key], 0) / 60_000);
      if (minutes("asleep") < MIN_NIGHT_MINUTES) continue;
      const phased = group.every((b) => b.phased);
      const date = format(new Date(group[group.length - 1].end), "yyyy-MM-dd");
      const night: SleepNight = {
        date, duration_minutes: minutes("asleep"), source,
        deep_sleep_minutes: phased ? minutes("deep") : null, rem_sleep_minutes: phased ? minutes("rem") : null,
      };
      const current = best.get(date);
      if (!current || (phased !== current.phased ? phased : night.duration_minutes > current.night.duration_minutes)) best.set(date, { night, phased });
    }
  }
  return [...best.values()].map((b) => b.night).sort((a, z) => a.date.localeCompare(z.date));
}

export const formatSleep = (minutes: number) => {
  const m = Math.round(minutes);
  return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}`;
};
export const isShortNight = (night?: SleepNight) => !!night && night.duration_minutes < SHORT_NIGHT_MINUTES;

export function sleepLevel(minutes: number): { label: string; low: boolean } {
  if (minutes < SHORT_NIGHT_MINUTES) return { label: "Nuit courte", low: true };
  if (minutes < RECOMMENDED_MINUTES) return { label: "Un peu courte", low: true };
  return { label: minutes > LONG_NIGHT_MINUTES ? "Nuit longue" : "Bonne durée", low: false };
}

/** Average of recorded nights over the seven dates ending at `today`; missing nights are not zeros. */
export function weeklySleep(nights: SleepNight[], today: string): { average: number; count: number } | null {
  const from = new Date(`${today}T12:00:00`);
  from.setDate(from.getDate() - 6);
  const week = nights.filter((n) => n.date >= format(from, "yyyy-MM-dd") && n.date <= today);
  return week.length ? { average: week.reduce((s, n) => s + n.duration_minutes, 0) / week.length, count: week.length } : null;
}

/** Calories eaten after shorter and longer nights. Days without meals and today (unfinished) are skipped. */
export function compareIntake(nights: SleepNight[], days: { key: string; calories?: number | null }[], today: string) {
  const byDate = new Map(nights.map((n) => [n.date, n]));
  const short: number[] = [], rested: number[] = [];
  for (const d of days) {
    const night = byDate.get(d.key);
    if (!night || d.key >= today || !(Number(d.calories) > 0)) continue;
    (night.duration_minutes < RECOMMENDED_MINUTES ? short : rested).push(Number(d.calories));
  }
  const mean = (v: number[]) => Math.round(v.reduce((a, b) => a + b, 0) / v.length);
  const ready = short.length >= MIN_COMPARED_DAYS && rested.length >= MIN_COMPARED_DAYS;
  return { shortDays: short.length, restedDays: rested.length, short: ready ? mean(short) : null, rested: ready ? mean(rested) : null };
}
