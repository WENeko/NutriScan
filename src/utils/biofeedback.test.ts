import { describe, expect, it } from "vitest";
import { analyzeFeedback, toleranceOf, type MealFeedback } from "./biofeedback";

const fb = (id: string, over: Partial<MealFeedback> = {}): MealFeedback => ({
  meal_id: id, energy: null, digestive_comfort: 5, satiety: null, tags: [], workout_close: false, poor_sleep: false, caffeine: false, recorded_at: "2026-12-27T12:00:00Z", ...over,
});
const series = (prefix: string, count: number, food: string, over: (i: number) => Partial<MealFeedback>) => ({
  feedback: Array.from({ length: count }, (_, i) => fb(`${prefix}${i}`, over(i))),
  items: Array.from({ length: count }, (_, i) => ({ meal_id: `${prefix}${i}`, name: food })),
});
const run = (...groups: ReturnType<typeof series>[]) => analyzeFeedback(groups.flatMap((g) => g.feedback), groups.flatMap((g) => g.items));
const rice = series("r", 6, "Riz", () => ({}));

describe("seuil minimal de 5 occurrences", () => {
  it("shows nothing for four occurrences and a badge from the fifth", () => {
    const milk = (n: number) => series("m", n, "Lait", () => ({ digestive_comfort: 1, tags: ["gaz"] }));
    expect(toleranceOf(run(milk(4), rice).insights, "Lait")).toBeUndefined();
    expect(toleranceOf(run(milk(5), rice).insights, "lait")).toMatchObject({ kind: "sensitive", occurrences: 5, value: 1, others: 0, topTag: "gaz" });
  });
  it("counts a food once per meal", () => {
    const four = series("m", 4, "Lait", () => ({ digestive_comfort: 1 }));
    expect(toleranceOf(run({ ...four, items: [...four.items, ...four.items] }, rice).insights, "Lait")).toBeUndefined();
  });
  it("ignores feedback whose meal no longer exists", () => {
    const milk = series("m", 5, "Lait", () => ({ digestive_comfort: 1 }));
    const result = run({ ...milk, items: milk.items.slice(1) }, rice);
    expect(result.mealCount).toBe(10); expect(toleranceOf(result.insights, "Lait")).toBeUndefined();
  });
});

describe("fausses corrélations", () => {
  it.each(["workout_close", "caffeine"] as const)("sets %s meals aside for digestion", (marker) => {
    const milk = series("m", 5, "Lait", (i) => ({ digestive_comfort: 1, [marker]: i === 0 }));
    expect(toleranceOf(run(milk, rice).insights, "Lait")).toBeUndefined();
  });
  it("sets poor sleep aside for energy but not for digestion", () => {
    const pasta = series("p", 5, "Pâtes", () => ({ energy: 1, digestive_comfort: 1, poor_sleep: true }));
    const other = series("r", 5, "Riz", () => ({ energy: 5 }));
    const kinds = run(pasta, other).insights.filter((i) => i.name === "Pâtes").map((i) => i.kind);
    expect(kinds).toEqual(["sensitive"]);
  });
  it("blames no food when every meal is uncomfortable", () => {
    const milk = series("m", 5, "Lait", () => ({ digestive_comfort: 1 }));
    const bad = series("r", 5, "Riz", () => ({ digestive_comfort: 1 }));
    expect(run(milk, bad).insights).toEqual([]);
  });
  it("claims no association without five comparison meals", () => {
    expect(run(series("m", 5, "Lait", () => ({ digestive_comfort: 1 })), series("r", 4, "Riz", () => ({}))).insights).toEqual([]);
  });
});

it("compares mean energy with and without the food", () => {
  const pasta = series("p", 5, "Pâtes", () => ({ energy: 2 }));
  const other = series("r", 5, "Riz", () => ({ energy: 4 }));
  expect(run(pasta, other).insights).toContainEqual(expect.objectContaining({ name: "Pâtes", kind: "low_energy", value: 2, others: 4 }));
});
it("keeps an unrated gauge unknown instead of counting it as comfortable", () => {
  expect(run(series("m", 5, "Lait", () => ({ digestive_comfort: null, energy: 3 }))).insights).toEqual([]);
});
