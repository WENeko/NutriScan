import { describe, it, expect, vi } from "vitest";
import { parseWidgetUrl, initWidgetDeepLinks, consumePendingIntent, WIDGET_INTENT_EVENT } from "./widgetDeepLinks";

vi.mock("@capacitor/app", () => ({ App: {
  getLaunchUrl: vi.fn(async () => ({ url: "nutriscan://water" })),
  addListener: vi.fn(async () => ({ remove: vi.fn() })),
} }));

describe("Android shortcuts", () => {
  it("opens the meal camera", () => {
    expect(parseWidgetUrl("nutriscan://scan?source=camera")).toEqual({ type: "scan", source: "camera" });
  });
  it("opens a shared meal link and a received meal file", () => {
    expect(parseWidgetUrl("nutriscan://meal#AbC-_9")).toEqual({ type: "meal", raw: "nutriscan://meal#AbC-_9" });
    expect(parseWidgetUrl("content://com.whatsapp/1")).toEqual({ type: "mealFile", uri: "content://com.whatsapp/1" });
  });
  it("opens the barcode scanner", () => {
    expect(parseWidgetUrl("nutriscan://barcode")).toEqual({ type: "barcode" });
  });
  it("adds exactly 250 ml, ignoring arbitrary URL amounts", () => {
    expect(parseWidgetUrl("nutriscan://water?amount=999")).toEqual({ type: "water", amountMl: 250 });
  });
  it("preserves gallery and favorite widget links", () => {
    expect(parseWidgetUrl("nutriscan://scan?source=gallery")).toEqual({ type: "scan", source: "gallery" });
    expect(parseWidgetUrl("nutriscan://quicklog?meal_id=abc")).toEqual({ type: "quicklog", mealId: "abc" });
    expect(parseWidgetUrl("https://example.com/water")).toBeNull();
  });
  it("consumes a cold-launch action once, without replay on remount", async () => {
    const handled = vi.fn(() => consumePendingIntent());
    window.addEventListener(WIDGET_INTENT_EVENT, handled);
    await initWidgetDeepLinks();
    expect(handled).toHaveReturnedWith({ type: "water", amountMl: 250 });
    expect(handled).toHaveBeenCalledTimes(1);
    expect(consumePendingIntent()).toBeNull();
    window.removeEventListener(WIDGET_INTENT_EVENT, handled);
  });
});