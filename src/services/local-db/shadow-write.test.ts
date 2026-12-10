import { beforeEach, describe, expect, it, vi } from "vitest";
const db = vi.hoisted(() => ({ batch: vi.fn().mockResolvedValue(undefined), query: vi.fn().mockResolvedValue([]), run: vi.fn() }));
vi.mock("./sqlite-client", () => ({ localDb: db }));
vi.mock("./local-media", () => ({ captureMealPhoto: vi.fn().mockResolvedValue(undefined) }));
import { MIRRORED_TABLES, recordKey, writeMirrorRows, withMirrorLock } from "./shadow-write";

beforeEach(() => vi.clearAllMocks());
describe("SQLite canonical writes", () => {
  it.each([...MIRRORED_TABLES])("preserves the full %s record without inventing nutrients", async (table) => {
    const row = { id: "r", user_id: "u", recorded_at: "2026-12-10", local_date: "2026-12-10", provider_id: "p",
      source_package: "approved", start_time: "s", end_time: "e", nutrients_std: { calcium: 0, fiber: null }, novel_column: { future: true } };
    await writeMirrorRows(table, "save", [row]);
    const statement = db.batch.mock.calls[0][0][0];
    expect(JSON.parse(statement.values[4])).toEqual(row);
    expect(statement.sql).toContain("ON CONFLICT"); expect(statement.sql).not.toContain("REPLACE");
  });
  it("uses the same key across upserts even if a server-generated id changes", () => {
    expect(recordKey("body_composition", { id: "old", user_id: "u", recorded_at: "d" }))
      .toBe(recordKey("body_composition", { id: "new", user_id: "u", recorded_at: "d" }));
  });
  it("does not merge different accounts", () => {
    expect(recordKey("goals_history", { user_id: "a", recorded_at: "d" }))
      .not.toBe(recordKey("goals_history", { user_id: "b", recorded_at: "d" }));
  });
  it("rejects missing identity rather than manufacturing a duplicate", async () => {
    await expect(writeMirrorRows("meals", "save", [{}])).rejects.toThrow("Identité locale manquante");
    expect(db.batch).not.toHaveBeenCalled();
  });
  it("deletes meal, ingredients and photo atomically", async () => {
    await writeMirrorRows("meals", "delete", [{ id: "m", user_id: "u" }]);
    const statements = db.batch.mock.calls[0][0];
    expect(statements).toHaveLength(3); expect(statements[1].values).toEqual(["m"]);
    expect(statements[2].sql).toContain("local_media");
  });
  it("deletes a recipe and its child ingredients together", async () => {
    await writeMirrorRows("custom_foods", "delete", [{ id: "r" }]);
    expect(db.batch.mock.calls[0][0][1].sql).toContain("recipe_ingredients");
  });
  it("links recipe ingredients using actual custom_food_id", async () => {
    db.query.mockResolvedValueOnce([{ user_id: "u" }]);
    await writeMirrorRows("recipe_ingredients", "save", [{ id: "i", custom_food_id: "r" }]);
    expect(db.batch.mock.calls[0][0][0].values.slice(2, 4)).toEqual(["u", "r"]);
  });
  it("serializes writes and continues after an error", async () => {
    const events: string[] = [];
    let release!: () => void;
    const first = withMirrorLock(async () => { events.push("start"); await new Promise<void>((resolve) => { release = resolve; }); events.push("end"); throw new Error("failed"); });
    const handled = first.catch(() => {});
    const second = withMirrorLock(async () => { events.push("next"); });
    await Promise.resolve(); expect(events).toEqual(["start"]);
    release(); await handled; await second; expect(events).toEqual(["start", "end", "next"]);
  });
});
