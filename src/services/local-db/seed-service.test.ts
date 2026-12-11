import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  preferences: new Map<string, string>(),
  init: vi.fn(), query: vi.fn(), batch: vi.fn(), from: vi.fn(), write: vi.fn(),
}));
vi.mock("@capacitor/preferences", () => ({ Preferences: {
  get: vi.fn(async ({ key }: { key: string }) => ({ value: mocks.preferences.get(key) ?? null })),
  set: vi.fn(async ({ key, value }: { key: string; value: string }) => { mocks.preferences.set(key, value); }),
} }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {
  auth: { getUser: async () => ({ data: { user: { id: "disposable-test-user" } }, error: null }) },
  from: mocks.from,
} }));
vi.mock("./sqlite-client", () => ({ localDb: { init: mocks.init, query: mocks.query, batch: mocks.batch } }));
vi.mock("./shadow-write", () => ({
  MIRRORED_TABLES: new Set(["profiles"]), MIRROR_REPAIR_KEY: "repair",
  withMirrorLock: (work: () => Promise<unknown>) => work(), writeMirrorRows: mocks.write,
  recordKey: (rowTable: string, row: { id: string }) => row.id,
}));
import { runInitialSeed, SEED_COMPLETED_KEY } from "./seed-service";

const key = `${SEED_COMPLETED_KEY}:disposable-test-user`;
beforeEach(() => {
  vi.clearAllMocks(); mocks.preferences.clear();
  mocks.init.mockResolvedValue(undefined); mocks.query.mockResolvedValue([]);
  mocks.batch.mockResolvedValue(undefined); mocks.write.mockResolvedValue(undefined);
  const builder = { select: () => builder, eq: () => builder, order: () => builder,
    range: async () => ({ data: [], error: null }) };
  mocks.from.mockReturnValue(builder);
});
describe("initial seed completion", () => {
  it("never repeats a successful seed, even when a mirror repair is requested", async () => {
    expect((await runInitialSeed()).success).toBe(true);
    expect(mocks.preferences.get(key)).toBe("true");
    mocks.preferences.set("repair", "true");
    expect((await runInitialSeed()).success).toBe(true);
    expect(mocks.from).toHaveBeenCalledTimes(1);
    expect(mocks.preferences.get("repair")).toBe("true");
  });
  it("does not mark partial data as completed and allows retry after failure", async () => {
    mocks.write.mockRejectedValueOnce(new Error("disk full"));
    expect((await runInitialSeed()).success).toBe(false);
    expect(mocks.preferences.has(key)).toBe(false);
    expect((await runInitialSeed()).success).toBe(true);
    expect(mocks.preferences.get(key)).toBe("true");
  });
  it("shares concurrent imports without copying twice", async () => {
    const results = await Promise.all([runInitialSeed(), runInitialSeed()]);
    expect(results.every(result => result.success)).toBe(true);
    expect(mocks.from).toHaveBeenCalledTimes(1);
  });
});