import { describe, it, expect } from "vitest";
import {
  encodeSharedMeal,
  decodeSharedMealInput,
  scaleSharedMeal,
  resizeSharedItem,
  buildSharedMealFromRows,
  extractSharedMealToken,
  MealShareError,
  QR_CHAR_LIMIT,
  type SharedMealV1,
} from "./meal-sharing";

const sampleMeal: SharedMealV1 = {
  v: 1,
  name: "Poulet riz brocolis",
  peri_workout: "post_workout",
  custom_defs: [
    { key: "creatine_g", label: "Créatine", unit: "g" },
    { key: "choline_mg", label: "Choline", unit: "mg" },
  ],
  items: [
    {
      name: "Blanc de poulet",
      weight_g: 180,
      calories: 297,
      proteins: 55.8,
      carbs: 0,
      fats: 6.5,
      nutrients_std: { sodium_mg: 130, potassium_mg: 460, iron_mg: 1.8, zinc_mg: 1.6, vitamin_b12_mcg: 0.6 },
      nutrients_custom: { creatine_g: 0.8, choline_mg: 150 },
    },
    {
      name: "Riz basmati cuit",
      weight_g: 200,
      calories: 260,
      proteins: 5.4,
      carbs: 56,
      fats: 0.6,
      barcode: "3228857000166",
      nutrients_std: { fiber: 1.2, magnesium_mg: 24, vitamin_b9_mcg: 8 },
    },
  ],
};

describe("meal-sharing", () => {
  it("encodes and decodes a full meal round-trip via block and nutriscan:// URI", async () => {
    const encoded = await encodeSharedMeal(sampleMeal);
    expect(encoded.block.startsWith("[NUTRISCAN:v1:")).toBe(true);
    expect(encoded.uri.startsWith("nutriscan://meal#")).toBe(true);
    expect(encoded.exceedsQrLimit).toBe(false);
    expect(extractSharedMealToken(encoded.fullText)).toBe(encoded.data);
    expect(extractSharedMealToken(encoded.uri)).toBe(encoded.data);

    const { meal, ignoredCustomKeys } = await decodeSharedMealInput(encoded.fullText, ["creatine_g", "choline_mg"]);
    expect(ignoredCustomKeys).toEqual([]);
    expect(meal.name).toBe("Poulet riz brocolis");
    expect(meal.peri_workout).toBe("post_workout");
    expect(meal.items).toHaveLength(2);
    expect(meal.items[0]!.nutrients_std.vitamin_b12_mcg).toBe(0.6);
    expect(meal.items[0]!.nutrients_custom?.creatine_g).toBe(0.8);
    expect(meal.items[1]!.barcode).toBe("3228857000166");
  });

  it("ignores unknown custom micronutrients cleanly without failing", async () => {
    const encoded = await encodeSharedMeal(sampleMeal);
    const { meal, ignoredCustomKeys } = await decodeSharedMealInput(encoded.block, ["creatine_g"]);
    expect(ignoredCustomKeys).toEqual(["choline_mg"]);
    expect(meal.items[0]!.nutrients_custom).toEqual({ creatine_g: 0.8 });
    expect(meal.custom_defs?.map((d) => d.key)).toEqual(["creatine_g"]);
  });

  it("rejects truncated, corrupted, and oversized/bomb payloads", async () => {
    const encoded = await encodeSharedMeal(sampleMeal);
    const truncated = `[NUTRISCAN:v1:${encoded.data.slice(0, 12)}]`;
    await expect(decodeSharedMealInput(truncated)).rejects.toThrow(MealShareError);
    await expect(decodeSharedMealInput("bonjour sans bloc")).rejects.toMatchObject({ code: "invalid_format" });

    // Zip-bomb: highly repetitive JSON compressed into tiny deflate stream
    const bomb = new TextEncoder().encode("A".repeat(200_000));
    const cs = new CompressionStream("deflate-raw");
    const w = cs.writable.getWriter();
    const writePromise = w.write(bomb).then(() => w.close());
    const r = cs.readable.getReader();
    const chunks: Uint8Array[] = [];
    for (;;) {
      const { value, done } = await r.read();
      if (done) break;
      chunks.push(value);
    }
    await writePromise;
    const flat = new Uint8Array(chunks.reduce((s, c) => s + c.length, 0));
    let off = 0;
    for (const c of chunks) { flat.set(c, off); off += c.length; }
    let bin = "";
    for (let i = 0; i < flat.length; i++) bin += String.fromCharCode(flat[i]!);
    const b64u = btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
    await expect(decodeSharedMealInput(`[NUTRISCAN:v1:${b64u}]`)).rejects.toThrow(MealShareError);
  });

  it("scales portions cleanly with rounded grams and recalculated totals", () => {
    const scaled = scaleSharedMeal(sampleMeal, 50);
    expect(scaled.items[0]!.weight_g).toBe(90);
    expect(scaled.items[1]!.weight_g).toBe(100);
    expect(scaled.items[0]!.calories).toBe(149);
    expect(scaled.items[1]!.calories).toBe(130);
    expect(scaled.totals.calories).toBe(279);
    expect(scaled.totals.proteins).toBe(30.6);

    // Clamps out-of-range portions to [25, 250]
    expect(scaleSharedMeal(sampleMeal, 10).portionPct).toBe(25);
    expect(scaleSharedMeal(sampleMeal, 400).portionPct).toBe(250);
  });

  it("keeps tiny and zero micros, leaves unknown ones absent, and resizes one ingredient", async () => {
    const built = buildSharedMealFromRows({ meal_name: "Œuf" }, [{ name: "Œuf", quantity: "50", calories: 70, proteins: 6, carbs: 0, fats: 5,
      nutrients_std: { vitamin_b12_mcg: 0.04, fiber: 0, iron_mg: null }, nutrients_custom: {} }]);
    const { meal } = await decodeSharedMealInput((await encodeSharedMeal(built)).uri, []);
    expect(meal.items[0]!.nutrients_std).toEqual({ vitamin_b12_mcg: 0.04, fiber: 0 });
    const resized = scaleSharedMeal({ ...meal, items: [resizeSharedItem(meal.items[0]!, 100)] }, 50);
    expect(resized.items[0]).toMatchObject({ weight_g: 50, calories: 70, proteins: 6 });
  });

  it("flags exceedsQrLimit when encoded payload crosses the 2000-char threshold", async () => {
    const bigMeal: SharedMealV1 = {
      v: 1,
      name: "Festin complet multi-ingrédients",
      items: Array.from({ length: 75 }, (_, i) => ({
        name: `Ingrédient unique numéro ${i}-${Math.sin(i + 1).toFixed(6)}`,
        weight_g: 50 + i * 3,
        calories: 110 + i * 7,
        proteins: 6.3 + (i % 9),
        carbs: 12.7 + (i % 13),
        fats: 3.1 + (i % 7),
        barcode: `32288570${String(10000 + i * 37)}`,
        nutrients_std: {
          fiber: 1.5 + (i % 5),
          sugar: 2.3 + (i % 4),
          saturated_fat: 0.9 + (i % 3),
          sodium_mg: 40 + i * 5,
          potassium_mg: 120 + i * 11,
          magnesium_mg: 18 + i,
          calcium_mg: 35 + i * 2,
          iron_mg: 0.7 + (i % 6) * 0.2,
          zinc_mg: 0.5 + (i % 4) * 0.3,
          vitamin_c_mg: 4 + i * 0.5,
        },
      })),
    };
    const encoded = await encodeSharedMeal(bigMeal);
    expect(encoded.block.length).toBeGreaterThan(QR_CHAR_LIMIT);
    expect(encoded.exceedsQrLimit).toBe(true);
  });
});