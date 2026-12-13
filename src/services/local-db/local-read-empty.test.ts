import { beforeEach, describe, expect, it, vi } from "vitest";

const { query } = vi.hoisted(() => ({ query: vi.fn() }));
vi.mock("./sqlite-client", () => ({ localDb: { query } }));
vi.mock("@capacitor/preferences", () => ({ Preferences: { get: vi.fn() } }));

import { readLocal } from "./local-read";
import { SEED_COMPLETED_KEY } from "./seed-service";

describe("lectures locales vides", () => {
  beforeEach(() => {
    query.mockReset();
    localStorage.clear();
    localStorage.setItem(`${SEED_COMPLETED_KEY}:user`, "true");
  });

  it("conserve un tableau vide sans replier sur le cloud", async () => {
    query.mockResolvedValue([]);
    await expect(readLocal("meals", [["select", "*"], ["eq", "user_id", "user"]])).resolves.toEqual({ data: [], error: null });
  });

  it("conserve un maybeSingle absent sans replier sur le cloud", async () => {
    query.mockResolvedValue([]);
    await expect(readLocal("training_day_overrides", [["select", "*"], ["eq", "user_id", "user"], ["maybeSingle"]])).resolves.toEqual({ data: null, error: null });
  });

  it("lit les ingrédients après vérification de leurs repas et de leur compte", async () => {
    query.mockImplementation(async (sql: string) => sql.includes("SELECT DISTINCT user_id")
      ? [{ user_id: "user", record_key: "[\"meal\"]" }]
      : [{ data_json: JSON.stringify({ id: "item", meal_id: "meal", name: "Riz" }) }]);
    await expect(readLocal("meal_items", [["select", "*"], ["in", "meal_id", ["meal"]]])).resolves.toEqual({
      data: [{ id: "item", meal_id: "meal", name: "Riz" }], error: null,
    });
  });
});
