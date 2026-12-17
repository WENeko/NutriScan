import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ execute: vi.fn(), query: vi.fn(), run: vi.fn(), platform: vi.fn(() => "android") }));
vi.mock("@capacitor/core", () => ({ Capacitor: { getPlatform: mocks.platform } }));
vi.mock("./sqlite-client", () => ({ localDb: mocks }));
import { flushWidgetWrites, hasPendingWidgetWrites } from "./widget-outbox";

const operations = [
  { table: "meals", payload: [{ id: "meal", user_id: "u" }] },
  { table: "meal_items", payload: [{ id: "item", meal_id: "meal" }] },
];
const row = { id: "meal", data_json: JSON.stringify(operations) };
function source(errors: any[] = [null, null]) {
  const upsert = vi.fn().mockImplementation(async () => ({ error: errors.shift() }));
  return { auth: { getSession: vi.fn().mockResolvedValue({ data: { session: { user: { id: "u" } } } }) }, from: vi.fn(() => ({ upsert })), upsert };
}
beforeEach(() => {
  vi.clearAllMocks();
  mocks.platform.mockReturnValue("android");
  mocks.execute.mockResolvedValue(undefined);
  mocks.query.mockResolvedValue([row]);
  mocks.run.mockResolvedValue({ changes: 1 });
});
describe("durable widget replication", () => {
  it("keeps SQLite operations intact on network failure", async () => {
    expect(await flushWidgetWrites(source([{ message: "offline" }]))).toBe(false);
    expect(mocks.run).not.toHaveBeenCalled();
    expect(await hasPendingWidgetWrites()).toBe(true);
  });
  it("retries stable identities and removes the record only after both writes", async () => {
    const failed = source([null, { message: "offline" }]);
    expect(await flushWidgetWrites(failed)).toBe(false);
    expect(mocks.run).not.toHaveBeenCalled();
    const retry = source();
    expect(await flushWidgetWrites(retry)).toBe(true);
    expect(retry.upsert.mock.calls).toEqual(operations.map((o) => [o.payload, { onConflict: "id" }]));
    expect(mocks.run).toHaveBeenCalledWith("DELETE FROM local_widget_outbox WHERE id = ? AND user_id = ?", ["meal", "u"]);
  });
  it("does not send a previous user's queue under another account", async () => {
    mocks.query.mockResolvedValue([]);
    const cloud = source();
    await flushWidgetWrites(cloud);
    expect(mocks.query).toHaveBeenCalledWith(expect.stringContaining("WHERE user_id = ?"), ["u"]);
    expect(cloud.from).not.toHaveBeenCalled();
  });
  it("fails closed on unreadable SQLite and stops on sign-out", async () => {
    mocks.query.mockRejectedValueOnce(new Error("busy"));
    expect(await hasPendingWidgetWrites()).toBe(true);
    const cloud = source();
    cloud.auth.getSession.mockResolvedValueOnce({ data: { session: { user: { id: "u" } } } })
      .mockResolvedValueOnce({ data: { session: null } });
    expect(await flushWidgetWrites(cloud)).toBe(false);
    expect(cloud.from).not.toHaveBeenCalled();
  });
});