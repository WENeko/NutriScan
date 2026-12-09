/**
 * Sport calories — filtrage par source + dédoublonnage temporel + lissage 7 jours.
 */
import { supabase } from "@/integrations/supabase/client";
import { format, startOfWeek, subDays } from "date-fns";

export function completedSportDayKeys(today = new Date()): string[] {
  return Array.from({ length: 7 }, (_, index) => {
    const day = new Date(today);
    day.setDate(day.getDate() - index - 1);
    return format(day, "yyyy-MM-dd");
  });
}

/**
 * 14 jours fermés des 2 semaines civiles complètes (lundi S-2 au dimanche S-1).
 * Totalement fixe du lundi au dimanche : aucune fluctuation quotidienne ni perturbation
 * si une séance est décalée d'un jour au cours de la semaine.
 */
export function twoCompletedWeeksSportDayKeys(today = new Date()): string[] {
  const currentMonday = startOfWeek(today, { weekStartsOn: 1 });
  return Array.from({ length: 14 }, (_, index) => {
    const day = subDays(currentMonday, 14 - index);
    return format(day, "yyyy-MM-dd");
  });
}

export interface SportSample {
  source_package: string;
  source_name?: string | null;
  start_time: string; // ISO
  end_time: string;   // ISO
  value_kcal: number;
  recorded_date: string; // YYYY-MM-DD local
}

/** Read all pages; missing days stay absent rather than becoming measured zeros. */
export async function loadSportCaloriesByDate(userId: string, from: string, to: string, allowed: string[]): Promise<Record<string, number>> {
  if (!allowed.length) return {};
  const byDay: Record<string, SportSample[]> = {};
  for (let offset = 0; ; offset += 500) {
    const { data, error } = await supabase.from("sport_activity_samples")
      .select("source_package, start_time, end_time, value_kcal, recorded_date")
      .eq("user_id", userId).gte("recorded_date", from).lte("recorded_date", to)
      .in("source_package", allowed).order("start_time").order("id").range(offset, offset + 499);
    if (error) throw error;
    for (const sample of data ?? []) (byDay[sample.recorded_date] ||= []).push(sample);
    if (!data || data.length < 500) break;
  }
  return Object.fromEntries(Object.entries(byDay).map(([date, rows]) => [date, aggregateSportCalories(rows, allowed)]));
}

/** Agrège les kcal d'un set de samples (un jour donné) après filtrage par sources
 *  autorisées et dédoublonnage temporel (chevauchements → on garde le max). */
export function aggregateSportCalories(
  samples: SportSample[],
  allowedSources: string[]
): number {
  if (!samples.length || !allowedSources.length) return 0;
  const allow = new Set(allowedSources);
  const filtered = samples
    .filter((s) => allow.has(s.source_package))
    .map((s) => ({
      start: new Date(s.start_time).getTime(),
      end: new Date(s.end_time).getTime(),
      kcal: Number(s.value_kcal) || 0,
    }))
    .sort((a, b) => a.start - b.start);

  // Dédup chevauchement : si chevauche le précédent retenu, on garde le max.
  const kept: typeof filtered = [];
  for (const cur of filtered) {
    const prev = kept[kept.length - 1];
    if (prev && cur.start < prev.end) {
      if (cur.kcal > prev.kcal) {
        prev.kcal = cur.kcal;
        prev.end = Math.max(prev.end, cur.end);
      }
    } else {
      kept.push({ ...cur });
    }
  }
  return kept.reduce((sum, s) => sum + s.kcal, 0);
}

/** Charge les samples des 7 jours révolus et calcule la moyenne quotidienne
/** Charge les samples des 2 semaines complètes (14 jours fermés de S-2 et S-1)
 *  et calcule la moyenne quotidienne. */
export async function computeSmoothedDailySport(
  userId: string,
  allowedSources: string[]
): Promise<number> {
  if (!allowedSources.length) return 0;

  const days = twoCompletedWeeksSportDayKeys();
  const startStr = days[0];
  const endStr = days[13];

  const { data } = await supabase
    .from("sport_activity_samples")
    .select("source_package, source_name, start_time, end_time, value_kcal, recorded_date")
    .eq("user_id", userId)
    .gte("recorded_date", startStr)
    .lte("recorded_date", endStr);

  if (!data || !data.length) return 0;

  const byDay = new Map<string, SportSample[]>();
  for (const s of data as any[]) {
    const arr = byDay.get(s.recorded_date) || [];
    arr.push(s as SportSample);
    byDay.set(s.recorded_date, arr);
  }

  let total = 0;
  for (const key of days) {
    total += aggregateSportCalories(byDay.get(key) || [], allowedSources);
  }
  return total / 14;
}

/** Retourne la moyenne de S-2 (jours 0..6) et de S-1 (jours 7..13) pour l'arbitrage. */
export async function loadTwoWeeksSportBreakdown(
  userId: string,
  allowedSources: string[]
): Promise<{ avgS2: number; avgS1: number; avg14: number }> {
  if (!allowedSources.length) return { avgS2: 0, avgS1: 0, avg14: 0 };
  const days = twoCompletedWeeksSportDayKeys();
  const startStr = days[0];
  const endStr = days[13];

  const { data } = await supabase
    .from("sport_activity_samples")
    .select("source_package, source_name, start_time, end_time, value_kcal, recorded_date")
    .eq("user_id", userId)
    .gte("recorded_date", startStr)
    .lte("recorded_date", endStr);

  const byDay = new Map<string, SportSample[]>();
  for (const s of (data || []) as any[]) {
    const arr = byDay.get(s.recorded_date) || [];
    arr.push(s as SportSample);
    byDay.set(s.recorded_date, arr);
  }

  let totalS2 = 0;
  for (let i = 0; i < 7; i++) {
    totalS2 += aggregateSportCalories(byDay.get(days[i]) || [], allowedSources);
  }
  let totalS1 = 0;
  for (let i = 7; i < 14; i++) {
    totalS1 += aggregateSportCalories(byDay.get(days[i]) || [], allowedSources);
  }

  const avgS2 = Math.round(totalS2 / 7);
  const avgS1 = Math.round(totalS1 / 7);
  const avg14 = Math.round((totalS2 + totalS1) / 14);
  return { avgS2, avgS1, avg14 };
}


/** Liste les packages détectés sur les 30 derniers jours. */
export async function listDetectedSources(
  userId: string
): Promise<{ package: string; name: string | null; samples: number }[]> {
  const since = new Date();
  since.setDate(since.getDate() - 30);
  const { data } = await supabase
    .from("sport_activity_samples")
    .select("source_package, source_name")
    .eq("user_id", userId)
    .gte("recorded_date", format(since, "yyyy-MM-dd"));

  if (!data) return [];
  const map = new Map<string, { name: string | null; samples: number }>();
  for (const r of data as any[]) {
    const cur = map.get(r.source_package) || { name: r.source_name, samples: 0 };
    cur.samples++;
    if (!cur.name && r.source_name) cur.name = r.source_name;
    map.set(r.source_package, cur);
  }
  return Array.from(map.entries()).map(([pkg, v]) => ({
    package: pkg,
    name: v.name,
    samples: v.samples,
  }));
}
