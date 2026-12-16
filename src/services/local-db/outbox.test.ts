import { describe, expect, it, vi } from "vitest";
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("./shadow-write", () => ({ mirrorRows: vi.fn().mockResolvedValue(undefined), markMirrorFailure: vi.fn(), recordKey: (_t: string, r: any) => String(r.id) }));
import { enqueueOutbox, flushOutbox, outboxPending } from "./outbox";

function source(responses: any[]) {
  const builder: any = { then: (r: any) => Promise.resolve(responses.shift()).then(r) };
  for (const m of ["insert", "delete", "eq", "select"]) builder[m] = () => builder;
  return { from: () => builder, auth: { getSession: async () => ({ data: { session: {} } }) } };
}

describe("cloud outbox", () => {
  it("keeps a write queued while the network fails and sends it later", async () => {
    enqueueOutbox({ table: "meals", op: "insert", payload: [{ id: "m" }], filters: [] });
    await flushOutbox(source([{ data: null, error: { message: "Failed to fetch", code: "" } }]));
    expect(outboxPending("meals")).toBe(true);
    await flushOutbox(source([{ data: [{ id: "m" }], error: null }]));
    expect(outboxPending()).toBe(false);
  });
});
