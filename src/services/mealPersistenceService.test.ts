import { beforeEach, expect, it, vi } from "vitest";
import { saveMealWithDualWrite } from "./mealPersistenceService";

const m = vi.hoisted(() => ({ batch: vi.fn(), mirror: vi.fn(), enqueue: vi.fn(), health: vi.fn() }));
vi.mock("./local-db/sqlite-client", () => ({ localDb: { batch: m.batch } }));
vi.mock("./local-db/shadow-write", () => ({ writeMirrorRows: m.mirror, markMirrorFailure: vi.fn() }));
vi.mock("./local-db/outbox", () => ({ enqueueOutbox: m.enqueue }));
vi.mock("./nutritionWriter", () => ({ writeMealToHealthConnect: m.health }));
vi.mock("./appLogger", () => ({ appLogger: { info: vi.fn(), error: vi.fn() } }));
vi.mock("./local-db/cloud-repository", () => ({ cloudRepository: { from: () => {
  const q: any = { select: () => q, eq: () => q, single: async () => ({ data: { custom_nutrients: [] } }) }; return q;
} } }));
const params = { userId: "test-user", stableId: "stable-id", requireLocal: true, mealData: { meal_name: "Magnésium · 2 gélules", total_calories: 0, total_proteins: 0, total_carbs: 0, total_fats: 0 }, items: [{ food_name: "Magnésium", calories: 0, proteins: 0, carbs: 0, fats: 0, magnesium_mg: 300 }] };
beforeEach(() => { vi.clearAllMocks(); m.batch.mockResolvedValue(undefined); m.health.mockResolvedValue(undefined); });
it("commit le repas et ses apports dans une seule transaction avant la réplication", async () => {
  const result = await saveMealWithDualWrite(params);
  expect(result.lovable.id).toBe("stable-id");
  expect(m.batch).toHaveBeenCalledTimes(1);
  const statements = m.batch.mock.calls[0][0];
  expect(statements).toHaveLength(2);
  expect(JSON.parse(statements[1].values[4]).nutrients_std.magnesium_mg).toBe(300);
  expect(m.mirror).not.toHaveBeenCalled();
  expect(m.batch.mock.invocationCallOrder[0]).toBeLessThan(m.enqueue.mock.invocationCallOrder[0]);
  expect(m.enqueue.mock.calls[0][0].op).toBe("upsert");
});
it("ne confirme ni ne réplique une prise si le commit local échoue", async () => {
  m.batch.mockRejectedValueOnce(new Error("disque plein"));
  await expect(saveMealWithDualWrite(params)).rejects.toThrow("disque plein");
  expect(m.enqueue).not.toHaveBeenCalled(); expect(m.health).not.toHaveBeenCalled();
});