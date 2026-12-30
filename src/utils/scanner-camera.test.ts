import { beforeEach, describe, expect, it } from "vitest";
import { getPreferredScannerCameraId, nextScannerCamera, savePreferredScannerCameraId, selectScannerCamera } from "./scanner-camera";

const cameras = [
  { id: "front", label: "Front camera" },
  { id: "wide", label: "Back camera" },
  { id: "macro", label: "Rear macro camera" },
];

describe("scanner camera preferences", () => {
  beforeEach(() => localStorage.clear());

  it("keeps the saved camera when it still exists", () => {
    expect(selectScannerCamera(cameras, "macro")?.id).toBe("macro");
  });

  it("prefers a rear camera without a saved choice", () => {
    expect(selectScannerCamera(cameras)?.id).toBe("wide");
  });

  it("cycles through every camera and wraps", () => {
    expect(nextScannerCamera(cameras, "wide")?.id).toBe("macro");
    expect(nextScannerCamera(cameras, "macro")?.id).toBe("front");
  });

  it("persists the selected camera", () => {
    savePreferredScannerCameraId("macro");
    expect(getPreferredScannerCameraId()).toBe("macro");
  });
});
