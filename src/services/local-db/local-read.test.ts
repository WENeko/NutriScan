import { describe, expect, it } from "vitest";
import { evaluate } from "./local-read";

const rows = [
  { id: "a", user_id: "u", created_at: "2026-12-10", calories: 500 },
  { id: "b", user_id: "u", created_at: "2026-12-11", calories: 300 },
];
describe("local read evaluation", () => {
  it("filters, orders, limits and projects", () => {
    expect(evaluate(rows, [["select", "id"], ["eq", "user_id", "u"], ["gte", "created_at", "2026-12-10"], ["order", "created_at", { ascending: false }], ["limit", 1]]))
      .toEqual({ data: [{ id: "b" }], error: null });
  });
  it("supports not-null filters and ranges", () => {
    const r = [...rows, { id: "c", user_id: "u", created_at: "2026-12-12", calories: null }];
    expect(evaluate(r, [["select", "id"], ["not", "calories", "is", null], ["order", "created_at"], ["range", 1, 1]]))
      .toEqual({ data: [{ id: "b" }], error: null });
    expect(evaluate(r, [["select", "*"], ["not", "calories", "eq", 1]])).toBeUndefined();
  });
  it("refuses unsupported chains so the cloud answers", () => {
    expect(evaluate(rows, [["select", "*, meal_items(*)"]])).toBeUndefined();
    expect(evaluate(rows, [["select", "*"], ["ilike", "id", "a"]])).toBeUndefined();
    expect(evaluate(rows, [["select", "*"], ["single"]])).toBeUndefined();
  });
});
