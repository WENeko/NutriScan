import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import BarcodeScanner from "./BarcodeScanner";
import { SCANNER_CAMERA_KEY } from "@/utils/scanner-camera";

const mocks = vi.hoisted(() => ({
  instances: [] as any[],
  cameras: [
    { id: "front", label: "Front camera" },
    { id: "wide", label: "Back camera" },
    { id: "macro", label: "Rear macro camera" },
  ],
}));

vi.mock("html5-qrcode", () => ({
  Html5Qrcode: class {
    static getCameras = vi.fn(async () => mocks.cameras);
    start = vi.fn(async () => undefined);
    stop = vi.fn(async () => undefined);
    applyVideoConstraints = vi.fn(async () => undefined);
    constructor() { mocks.instances.push(this); }
  },
}));

describe("BarcodeScanner camera selection", () => {
  beforeEach(() => {
    localStorage.clear();
    mocks.instances.length = 0;
  });

  it("uses a rear camera and switches to the next one", async () => {
    render(<BarcodeScanner onProductFound={vi.fn()} />);
    fireEvent.click(screen.getByText("Code-barres ou QR de repas"));
    await waitFor(() => expect(mocks.instances).toHaveLength(1));
    expect(mocks.instances[0].start.mock.calls[0][0]).toBe("wide");
    expect(localStorage.getItem(SCANNER_CAMERA_KEY)).toBe("wide");

    fireEvent.click(screen.getByRole("button", { name: "Changer de caméra" }));
    await waitFor(() => expect(mocks.instances).toHaveLength(2));
    expect(mocks.instances[0].stop).toHaveBeenCalled();
    expect(mocks.instances[1].start.mock.calls[0][0]).toBe("macro");
    expect(localStorage.getItem(SCANNER_CAMERA_KEY)).toBe("macro");
  });

  it("reuses the saved camera", async () => {
    localStorage.setItem(SCANNER_CAMERA_KEY, "macro");
    render(<BarcodeScanner onProductFound={vi.fn()} />);
    fireEvent.click(screen.getByText("Code-barres ou QR de repas"));
    await waitFor(() => expect(mocks.instances).toHaveLength(1));
    expect(mocks.instances[0].start.mock.calls[0][0]).toBe("macro");
  });
});
