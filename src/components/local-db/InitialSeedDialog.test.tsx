import React from "react";
import { cleanup, render, screen, waitFor, fireEvent } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ values: new Map<string, string>(), seed: vi.fn(), get: vi.fn() }));
vi.mock("@capacitor/core", () => ({ Capacitor: { getPlatform: () => "android" }, registerPlugin: vi.fn() }));
vi.mock("@capacitor/preferences", () => ({ Preferences: { get: mocks.get } }));
vi.mock("@/services/local-db/seed-service", () => ({
  SEED_COMPLETED_KEY: "nutriscan_local_seed_v2", runInitialSeed: mocks.seed,
}));
import { InitialSeedDialog } from "./InitialSeedDialog";
const key = "nutriscan_local_seed_v2:disposable-test-user";
beforeEach(() => {
  vi.clearAllMocks(); mocks.values.clear();
  mocks.get.mockImplementation(async ({ key }: { key: string }) => ({ value: mocks.values.get(key) ?? null }));
  mocks.seed.mockImplementation(async () => {
    mocks.values.set(key, "true");
    return { success: true, stats: { meals: 0, photos: 0, bodyMeasurements: 0, goals: 0 } };
  });
});
afterEach(cleanup);
describe("initial seed dialog lifecycle", () => {
  it("does not reopen on relaunch after success or because of a repair flag", async () => {
    const first = render(<InitialSeedDialog userId="disposable-test-user" />);
    await screen.findByText("Rapatriement local terminé avec succès !");
    first.unmount();
    mocks.values.set("nutriscan_local_mirror_needs_repair", "true");
    render(<InitialSeedDialog userId="disposable-test-user" />);
    await waitFor(() => expect(mocks.get).toHaveBeenCalledTimes(2));
    expect(mocks.seed).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
  it("dismissing an ongoing import never marks it completed", async () => {
    let finish: (result: unknown) => void;
    mocks.seed.mockImplementation(() => new Promise(resolve => { finish = resolve; }));
    render(<InitialSeedDialog userId="disposable-test-user" />);
    fireEvent.click(await screen.findByRole("button", { name: "Continuer en arrière-plan" }));
    expect(mocks.values.has(key)).toBe(false);
    finish!({ success: false, stats: {} });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(mocks.values.has(key)).toBe(false);
  });
});
