import { describe, expect, it, vi } from "vitest";
import { createCloudRepository } from "./cloud-repository";

function fixture(response: any, enabled = true, mirror = vi.fn().mockResolvedValue(undefined), readLocal = vi.fn().mockResolvedValue(undefined)) {
  const calls: any[] = [];
  const builder: any = { then: (resolve: any, reject: any) => Promise.resolve(response).then(resolve, reject) };
  for (const method of ["select", "insert", "upsert", "update", "delete", "eq", "in", "single", "maybeSingle", "order", "range"]) {
    builder[method] = (...args: any[]) => { calls.push([method, ...args]); return builder; };
  }
  const source = { from: vi.fn((_table: string) => builder), auth: { session: "unchanged" } };
  return { repository: createCloudRepository(source, () => enabled, mirror, readLocal, undefined, vi.fn().mockRejectedValue(new Error("no local")), vi.fn()), calls, mirror, source };
}

describe("phase 1 cloud repository", () => {
  it.each(["insert", "upsert", "update", "delete"])("mirrors %s only after cloud success with persisted identity", async (operation) => {
    const row = { id: "actual-server-id", user_id: "u", nutrients_std: { fiber: 3 }, is_favorite: true };
    const { repository, mirror } = fixture({ data: [row], error: null });
    const result = await repository.from("meals")[operation]({ id: "input-id" }).eq("user_id", "u");
    expect(mirror).toHaveBeenCalledWith("meals", operation === "delete" ? "delete" : "save", [row]);
    expect(result.data).toBeNull();
  });
  it("keeps projected single response while mirroring all fields", async () => {
    const row = { user_id: "u", goals: { proteins: 140 }, routing_config: { steps: [] } };
    const { repository, mirror, calls } = fixture({ data: row, error: null });
    const result = await repository.from("profiles").update({ goals: {} }).eq("user_id", "u").select("user_id").single();
    expect(result.data).toEqual({ user_id: "u" });
    expect(mirror).toHaveBeenCalledWith("profiles", "save", [row]);
    expect(calls).toContainEqual(["select", "*,user_id"]);
  });
  it("does not mirror a rejected cloud write", async () => {
    const { repository, mirror } = fixture({ data: null, error: { message: "denied" } });
    const result = await repository.from("water_logs").insert({ amount_ml: 250 });
    expect(result.error.message).toBe("denied"); expect(mirror).not.toHaveBeenCalled();
  });
  it("a local error never converts cloud success into failure", async () => {
    const { repository } = fixture({ data: [{ id: "m" }], error: null }, true, vi.fn().mockRejectedValue(new Error("disk full")));
    const result = await repository.from("meals").update({}).select().single();
    expect(result.error).toBeNull();
  });
  it("does not mirror reads or change authentication", async () => {
    const { repository, mirror, calls, source } = fixture({ data: [{ id: "m" }], error: null });
    await repository.from("meals").select("id").eq("user_id", "u");
    expect(calls).toContainEqual(["select", "id"]); expect(mirror).not.toHaveBeenCalled();
    expect(repository.auth).toBe(source.auth);
  });
  it("does not pretend to save SQLite on the web", async () => {
    const { repository, mirror, calls } = fixture({ data: null, error: null }, false);
    await repository.from("meals").insert({});
    expect(mirror).not.toHaveBeenCalled(); expect(calls).toEqual([["insert", {}]]);
  });
  it("reuses execution when a query is awaited twice", async () => {
    const { repository, mirror } = fixture({ data: [{ id: "m" }], error: null });
    const query = repository.from("meals").update({});
    await query; await query;
    expect(mirror).toHaveBeenCalledTimes(1);
  });
  it("does not alter global provider administration", async () => {
    const { repository, mirror, calls } = fixture({ data: null, error: null });
    await repository.from("ai_providers").delete().eq("id", "p");
    expect(mirror).not.toHaveBeenCalled(); expect(calls).not.toContainEqual(["select", "*"]);
  });
  it("serves reads from SQLite without calling the cloud", async () => {
    const local = { data: { user_id: "u", goals: { calories: 2200 } }, error: null };
    const { repository, mirror } = fixture({ data: null, error: { message: "offline" } }, true, undefined, vi.fn().mockResolvedValue(local));
    expect(await repository.from("profiles").select("*").eq("user_id", "u").single()).toEqual(local);
    expect(mirror).not.toHaveBeenCalled();
  });
  it("falls back to cloud when local misses and self-heals full rows only", async () => {
    const row = { id: "m", user_id: "u" };
    const { repository, mirror } = fixture({ data: [row], error: null });
    expect((await repository.from("meals").select("*").eq("user_id", "u")).data).toEqual([row]);
    expect(mirror).toHaveBeenCalledWith("meals", "save", [row]);
  });
});

describe("local-first id mutations", () => {
  it("deletes a meal locally before the cloud answers", async () => {
    let answer!: (v: any) => void;
    const builder: any = { then: (r: any, j: any) => new Promise((res) => { answer = res; }).then(r, j) };
    for (const m of ["delete", "eq", "select"]) builder[m] = () => builder;
    const mirror = vi.fn().mockResolvedValue(undefined);
    const repo = createCloudRepository({ from: () => builder } as any, () => true, mirror, vi.fn(), undefined, undefined, vi.fn());
    const result = await repo.from("meals").delete().eq("id", "m1");
    expect(result.error).toBeNull();
    expect(mirror).toHaveBeenCalledWith("meals", "delete", [{ id: "m1" }]);
  });
  it("patches an updated meal locally without waiting for the cloud", async () => {
    const builder: any = { then: () => new Promise(() => {}) };
    for (const m of ["update", "eq", "select"]) builder[m] = () => builder;
    const patch = vi.fn().mockResolvedValue(undefined);
    const repo = createCloudRepository({ from: () => builder } as any, () => true, vi.fn(), vi.fn(), patch, undefined, vi.fn());
    const result = await repo.from("meals").update({ is_favorite: true }).eq("id", "m1");
    expect(result.error).toBeNull();
    expect(patch).toHaveBeenCalledWith("meals", ["m1"], { is_favorite: true });
  });
  it("creates a row locally and queues the cloud copy without waiting", async () => {
    const builder: any = { then: () => { throw new Error("cloud must not be awaited"); } };
    for (const m of ["insert", "select", "single"]) builder[m] = () => builder;
    const merge = vi.fn(async (_t: string, rows: any[]) => rows);
    const enqueue = vi.fn();
    const repo = createCloudRepository({ from: () => builder } as any, () => true, vi.fn(), vi.fn(), undefined, merge, enqueue);
    const result = await repo.from("water_logs").insert({ user_id: "u", amount_ml: 250 }).select().single();
    expect(result.data.amount_ml).toBe(250);
    expect(result.data.id).toBeTruthy();
    expect(enqueue).toHaveBeenCalledWith(expect.objectContaining({ table: "water_logs", op: "insert", payload: result.data }));
  });
  it("applies a filtered update to matching local rows and returns them", async () => {
    const builder: any = { then: () => { throw new Error("cloud must not be awaited"); } };
    for (const m of ["update", "eq", "select"]) builder[m] = () => builder;
    const mirror = vi.fn().mockResolvedValue(undefined);
    const enqueue = vi.fn();
    const readLocal = vi.fn().mockResolvedValue({ data: [{ id: "m1", user_id: "u", meal_name: "a" }], error: null });
    const repo = createCloudRepository({ from: () => builder } as any, () => true, mirror, readLocal, undefined, undefined, enqueue);
    const result = await repo.from("meals").update({ meal_name: "b" }).eq("id", "m1").eq("user_id", "u").select("id");
    expect(result.data).toEqual([{ id: "m1" }]);
    expect(mirror).toHaveBeenCalledWith("meals", "save", [{ id: "m1", user_id: "u", meal_name: "b" }]);
    expect(enqueue).toHaveBeenCalledWith(expect.objectContaining({ op: "update", payload: { meal_name: "b" }, filters: [["eq", "id", "m1"], ["eq", "user_id", "u"]] }));
  });
});
