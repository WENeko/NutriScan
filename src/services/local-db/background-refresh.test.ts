import { describe, it, expect, vi } from "vitest";
import { createCloudRepository } from "./cloud-repository";

function fakeClient(rows: any[]) {
  const builder: any = { select: () => builder, eq: () => builder, then: (r: any) => Promise.resolve({ data: rows, error: null }).then(r) };
  return { from: () => builder };
}

describe("background refresh of widget meals", () => {
  it("returns local meals at once, then mirrors new cloud meals and signals one refresh", async () => {
    const mirror = vi.fn().mockResolvedValue(undefined);
    const events = vi.fn();
    window.addEventListener("nutriscan:local-refreshed", events);
    const repo = createCloudRepository(fakeClient([{ id: "a" }, { id: "widget" }]) as any, () => true, mirror, async () => ({ data: [{ id: "a" }], error: null }));
    const res = await repo.from("meals").select("*").eq("user_id", "u");
    expect(res.data).toEqual([{ id: "a" }]);
    await vi.waitFor(() => expect(events).toHaveBeenCalledTimes(1));
    expect(mirror).toHaveBeenCalledWith("meals", "save", [{ id: "a" }, { id: "widget" }]);
  });
  it("does not signal when the cloud matches the local copy", async () => {
    const mirror = vi.fn().mockResolvedValue(undefined);
    const repo = createCloudRepository(fakeClient([{ id: "a" }]) as any, () => true, mirror, async () => ({ data: [{ id: "a" }], error: null }));
    await repo.from("meals").select("*").eq("user_id", "u");
    await new Promise((r) => setTimeout(r, 10));
    expect(mirror).not.toHaveBeenCalled();
  });
});

describe("background reconciliation", () => {
  it("removes locally a meal deleted in the cloud and signals once", async () => {
    const mirror = vi.fn().mockResolvedValue(undefined);
    const repo = createCloudRepository(fakeClient([{ id: "a" }]) as any, () => true, mirror, async () => ({ data: [{ id: "a" }, { id: "gone" }], error: null }));
    await repo.from("meals").select("*").eq("user_id", "u2");
    await vi.waitFor(() => expect(mirror).toHaveBeenCalledWith("meals", "delete", [{ id: "gone" }]));
  });
});
