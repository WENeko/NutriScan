import { describe, expect, it, vi } from "vitest";
import { LocalDatabaseClient } from "./sqlite-client";
function native(version = 0) {
  return { open: vi.fn().mockResolvedValue(undefined), query: vi.fn().mockResolvedValue({ values: [{ user_version: version }] }),
    execute: vi.fn().mockResolvedValue(undefined), run: vi.fn().mockResolvedValue({ changes: 1 }), batch: vi.fn().mockResolvedValue(undefined), close: vi.fn() };
}
describe("SQLite migrations", () => {
  it("shares initialization and commits schema/version together", async () => {
    const plugin = native(1); const db = new LocalDatabaseClient(plugin, () => true);
    await Promise.all([db.init(), db.init()]);
    expect(plugin.open).toHaveBeenCalledTimes(1); expect(plugin.execute).toHaveBeenCalledTimes(1);
    const sql = plugin.execute.mock.calls[0][0].statements;
    expect(sql).toContain("local_cloud_rows"); expect(sql).toContain("PRAGMA user_version = 4");
    expect(sql).toContain("local_meal_feedback"); expect(sql).not.toMatch(/\b(DROP|DELETE)\b/);
    expect(sql).not.toContain("CREATE TABLE IF NOT EXISTS local_profile");
  });
  it("refuses newer schemas without modifying them", async () => {
    const plugin = native(5); const db = new LocalDatabaseClient(plugin, () => true);
    await expect(db.init()).rejects.toThrow("plus récente"); expect(plugin.execute).not.toHaveBeenCalled();
  });
  it("retries initialization after failure, never marking it successful", async () => {
    const plugin = native(); plugin.execute.mockRejectedValueOnce(new Error("disk full"));
    const db = new LocalDatabaseClient(plugin, () => true);
    await expect(db.init()).rejects.toThrow("disk full"); await db.init();
    expect(plugin.execute).toHaveBeenCalledTimes(2);
  });
  it("web cannot announce a persistent SQLite save", async () => {
    const plugin = native(); const db = new LocalDatabaseClient(plugin, () => false);
    await expect(db.run("INSERT", [])).rejects.toThrow("Android"); expect(plugin.run).not.toHaveBeenCalled();
  });
});
