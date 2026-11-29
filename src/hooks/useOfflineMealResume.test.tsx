import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { QueuedMeal } from "@/lib/offlineMealQueue";
import { useOfflineMealResume } from "./useOfflineMealResume";

const meal: QueuedMeal = { id: "one", userId: "a", createdAt: 1, timestamp: "2026-11-28T22:44", text: "riz", scale: null, workoutContext: "post_workout", contextChosen: true };
const tick = () => act(async () => { await vi.advanceTimersByTimeAsync(600); });
beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
  vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); });

describe("automatic offline draft resumption", () => {
  it("resumes oldest account-owned draft after reconnection, leaving validation to the user", async () => {
    const resume = vi.fn().mockResolvedValue(undefined);
    const meals = [meal, { ...meal, id: "two", createdAt: 2 }];
    const { rerender } = renderHook(({ online }) => useOfflineMealResume({ userId: "a", meals, online, busy: false, resume }), { initialProps: { online: false } });
    await tick(); expect(resume).not.toHaveBeenCalled();
    rerender({ online: true }); await tick();
    expect(resume).toHaveBeenCalledExactlyOnceWith(meal);
    expect(meals).toHaveLength(2);
  });
  it("waits for a current draft to be cleared and cancels a scheduled attempt on editing", async () => {
    const resume = vi.fn().mockResolvedValue(undefined);
    const { rerender } = renderHook(({ busy }) => useOfflineMealResume({ userId: "a", meals: [meal], online: true, busy, resume }), { initialProps: { busy: false } });
    rerender({ busy: true }); await tick(); expect(resume).not.toHaveBeenCalled();
    rerender({ busy: false }); await tick(); expect(resume).toHaveBeenCalledTimes(1);
  });
  it("does not loop after failure but allows a new connection attempt", async () => {
    const resume = vi.fn().mockRejectedValue(new Error("network"));
    const { rerender } = renderHook(({ online }) => useOfflineMealResume({ userId: "a", meals: [meal], online, busy: false, resume }), { initialProps: { online: true } });
    await tick(); rerender({ online: true }); await tick(); expect(resume).toHaveBeenCalledTimes(1);
    rerender({ online: false }); rerender({ online: true }); await tick(); expect(resume).toHaveBeenCalledTimes(2);
  });
  it("never resumes another account's draft or continues after unmount", async () => {
    const resume = vi.fn().mockResolvedValue(undefined);
    const { rerender, unmount } = renderHook(({ userId }) => useOfflineMealResume({ userId, meals: [meal], online: true, busy: false, resume }), { initialProps: { userId: "b" } });
    await tick(); expect(resume).not.toHaveBeenCalled();
    rerender({ userId: "a" }); unmount(); await tick(); expect(resume).not.toHaveBeenCalled();
  });
  it("defers hidden-page analysis until foreground", async () => {
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    const resume = vi.fn().mockResolvedValue(undefined);
    renderHook(() => useOfflineMealResume({ userId: "a", meals: [meal], online: true, busy: false, resume }));
    await tick(); expect(resume).not.toHaveBeenCalled();
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
    act(() => document.dispatchEvent(new Event("visibilitychange")));
    await tick(); expect(resume).toHaveBeenCalledTimes(1);
  });
});