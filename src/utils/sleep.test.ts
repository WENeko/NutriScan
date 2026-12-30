import { describe, expect, it } from "vitest";
import { compareIntake, isShortNight, nightsFromSamples, weeklySleep, type SleepNight } from "./sleep";

const at = (day: number, h: number, m = 0) => new Date(2026, 11, day, h, m).toISOString();
const session = (from: string, to: string, sourceId = "watch", stages?: [string, string, string][]) =>
  ({ startDate: from, endDate: to, sourceId, stages: stages?.map(([startDate, endDate, stage]) => ({ startDate, endDate, stage })) });
const night = (day: number, minutes: number): SleepNight =>
  ({ date: `2026-12-${String(day).padStart(2, "0")}`, duration_minutes: minutes, deep_sleep_minutes: null, rem_sleep_minutes: null, source: "watch" });

describe("sommeil", () => {
  it("date la nuit au réveil et retire le temps éveillé", () => {
    expect(nightsFromSamples([session(at(28, 23), at(29, 7), "watch", [
      [at(28, 23), at(29, 3), "light"], [at(29, 3), at(29, 4), "awake"], [at(29, 4), at(29, 5, 30), "deep"], [at(29, 5, 30), at(29, 7), "rem"],
    ])])).toEqual([{ date: "2026-12-29", duration_minutes: 420, deep_sleep_minutes: 90, rem_sleep_minutes: 90, source: "watch" }]);
  });
  it("n’additionne jamais deux applications ni deux copies de la même nuit", () => {
    const phases: [string, string, string][] = [[at(28, 23), at(29, 6), "light"]];
    const nights = nightsFromSamples([session(at(28, 22), at(29, 7), "phone"), session(at(28, 23), at(29, 6), "watch", phases), session(at(28, 23), at(29, 6), "watch", phases)]);
    expect(nights).toHaveLength(1);
    expect(nights[0]).toMatchObject({ duration_minutes: 420, source: "watch" });
  });
  it("réunit une nuit interrompue, ignore les siestes et laisse les phases inconnues vides", () => {
    expect(nightsFromSamples([session(at(28, 23), at(29, 3)), session(at(29, 4), at(29, 7)), session(at(29, 14), at(29, 15)), session(at(30, 14), at(30, 15))]))
      .toEqual([{ ...night(29, 420) }]);
  });
  it("signale seulement les nuits connues de moins de 6 h", () => {
    expect([isShortNight(night(1, 359)), isShortNight(night(1, 360)), isShortNight(undefined)]).toEqual([true, false, false]);
  });
  it("fait la moyenne des nuits reçues sur sept jours", () => {
    expect(weeklySleep([night(22, 100), night(24, 400), night(30, 500)], "2026-12-30")).toEqual({ average: 450, count: 2 });
  });
  it("compare les calories à partir de cinq jours de chaque côté, sans le jour en cours", () => {
    const nights = Array.from({ length: 11 }, (_, i) => night(i + 1, i % 2 ? 480 : 360));
    const days = nights.map((n, i) => ({ key: n.date, calories: i % 2 ? 2000 : 2300 }));
    expect(compareIntake(nights, days, "2026-12-11")).toEqual({ shortDays: 5, restedDays: 5, short: 2300, rested: 2000 });
    expect(compareIntake(nights, days.map((d, i) => (i ? d : { ...d, calories: 0 })), "2026-12-11")).toMatchObject({ shortDays: 4, short: null });
  });
});
