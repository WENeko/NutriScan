import { normalizeSearch } from "./tolerant-search";

/** Below this many comparable meals, nothing is shown: no badge, no association. */
export const MIN_OCCURRENCES = 5;
const SENSITIVE_RATE = 0.6;
const TOLERATED_RATE = 0.2;
const MIN_RATE_GAP = 0.2;
const MIN_SCORE_GAP = 1;

export const FEEDBACK_TAGS = [
  { value: "rgo", label: "RGO / acidité", digestive: true },
  { value: "gaz", label: "Gaz", digestive: true },
  { value: "lourdeur", label: "Lourdeur", digestive: true },
  { value: "soif", label: "Soif", digestive: false },
] as const;
export type FeedbackTag = typeof FEEDBACK_TAGS[number]["value"];
export type Gauge = "energy" | "digestive_comfort" | "satiety";

export interface MealFeedback {
  meal_id: string;
  energy: number | null;
  digestive_comfort: number | null;
  satiety: number | null;
  tags: FeedbackTag[];
  workout_close: boolean;
  poor_sleep: boolean;
  caffeine: boolean;
  recorded_at: string;
}

export type InsightKind = "sensitive" | "tolerated" | "thirst" | "low_energy" | "high_energy" | "low_satiety" | "high_satiety";
export interface FoodInsight {
  key: string;
  name: string;
  kind: InsightKind;
  occurrences: number;
  /** Rate (0–1) for digestion/thirst, mean score (1–5) for energy/satiety. */
  value: number;
  /** Same measure over comparable meals without this food; null when it plays no part (tolerated). */
  others: number | null;
  topTag?: FeedbackTag;
}

export const foodKey = (name: string) => normalizeSearch(name);
const isDigestive = (tag: FeedbackTag) => FEEDBACK_TAGS.some((t) => t.value === tag && t.digestive);
const mean = (values: number[]) => values.reduce((sum, v) => sum + v, 0) / values.length;

export const isGauge = (value: unknown): value is number => Number.isInteger(value) && (value as number) >= 1 && (value as number) <= 5;
export const hasFeedbackContent = (f: Pick<MealFeedback, Gauge | "tags">) =>
  isGauge(f.energy) || isGauge(f.digestive_comfort) || isGauge(f.satiety) || f.tags.length > 0;

/** null = this meal says nothing usable about digestion. */
function discomfort(f: MealFeedback): number | null {
  if (f.tags.some(isDigestive)) return 1;
  return f.digestive_comfort === null ? null : f.digestive_comfort <= 2 ? 1 : 0;
}

interface Signal {
  read: (f: MealFeedback) => number | null;
  confounded: (f: MealFeedback) => boolean;
}
// Short sleep distorts energy and appetite; exercise and caffeine distort every signal.
const active = (f: MealFeedback) => f.workout_close || f.caffeine;
const SIGNALS: Record<"digestion" | "thirst" | "energy" | "satiety", Signal> = {
  digestion: { read: discomfort, confounded: active },
  thirst: { read: (f) => (f.tags.includes("soif") ? 1 : 0), confounded: active },
  energy: { read: (f) => f.energy, confounded: (f) => active(f) || f.poor_sleep },
  satiety: { read: (f) => f.satiety, confounded: (f) => active(f) || f.poor_sleep },
};

/** Descriptive associations only: a food is compared with the user's other comparable meals. */
export function analyzeFeedback(feedback: MealFeedback[], items: { meal_id: string; name: string | null }[]) {
  const foodsByMeal = new Map<string, Map<string, string>>();
  for (const item of items) {
    const key = foodKey(item.name ?? "");
    if (!key) continue;
    if (!foodsByMeal.has(item.meal_id)) foodsByMeal.set(item.meal_id, new Map());
    foodsByMeal.get(item.meal_id)!.set(key, item.name!.trim());
  }
  const meals = feedback.filter((f) => foodsByMeal.has(f.meal_id));
  const names = new Map<string, string>();
  for (const f of meals) for (const [key, name] of foodsByMeal.get(f.meal_id)!) if (!names.has(key)) names.set(key, name);

  const insights: FoodInsight[] = [];
  for (const [signalName, signal] of Object.entries(SIGNALS) as [keyof typeof SIGNALS, Signal][]) {
    const usable = meals.flatMap((f) => {
      const value = signal.confounded(f) ? null : signal.read(f);
      return value === null ? [] : [{ f, value }];
    });
    for (const [key, name] of names) {
      const withFood = usable.filter(({ f }) => foodsByMeal.get(f.meal_id)!.has(key));
      if (withFood.length < MIN_OCCURRENCES) continue;
      const without = usable.filter(({ f }) => !foodsByMeal.get(f.meal_id)!.has(key));
      const value = mean(withFood.map((m) => m.value));
      const others = without.length >= MIN_OCCURRENCES ? mean(without.map((m) => m.value)) : null;
      const add = (kind: InsightKind, extra: Partial<FoodInsight> = {}) =>
        insights.push({ key, name, kind, occurrences: withFood.length, value, others, ...extra });

      if (signalName === "digestion" && value <= TOLERATED_RATE) { add("tolerated", { others: null }); continue; }
      // Without enough other meals there is nothing to compare with, so no association is claimed.
      if (others === null) continue;
      if (signalName === "digestion" || signalName === "thirst") {
        if (value < SENSITIVE_RATE || value - others < MIN_RATE_GAP - 1e-9) continue;
        if (signalName === "thirst") { add("thirst"); continue; }
        const counts = FEEDBACK_TAGS.filter((t) => t.digestive)
          .map((t) => ({ tag: t.value, n: withFood.filter(({ f }) => f.tags.includes(t.value)).length }))
          .sort((a, b) => b.n - a.n);
        add("sensitive", counts[0].n > 0 ? { topTag: counts[0].tag } : {});
      } else if (Math.abs(value - others) >= MIN_SCORE_GAP - 1e-9) {
        add(`${value < others ? "low" : "high"}_${signalName}` as InsightKind);
      }
    }
  }
  insights.sort((a, b) => b.occurrences - a.occurrences || a.name.localeCompare(b.name, "fr"));
  return {
    insights,
    mealCount: meals.length,
    setAside: meals.filter((f) => f.workout_close || f.poor_sleep || f.caffeine).length,
  };
}
export type BiofeedbackAnalysis = ReturnType<typeof analyzeFeedback>;

export const toleranceOf = (insights: FoodInsight[], name: string): FoodInsight | undefined => {
  const key = foodKey(name);
  return insights.find((i) => i.key === key && (i.kind === "sensitive" || i.kind === "tolerated"));
};
