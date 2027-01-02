import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import BodyHistoryDrawer from "./BodyHistoryDrawer";
import { deleteBodyMeasurement, listBodyMeasurements, listExerciseSessions, updateBodyMeasurement } from "@/services/body-history";

vi.mock("@/hooks/use-toast", () => ({ toast: vi.fn() }));
vi.mock("@/services/body-history", async () => {
  const actual = await vi.importActual<typeof import("@/services/body-history")>("@/services/body-history");
  return {
    ...actual,
    listBodyMeasurements: vi.fn(),
    listExerciseSessions: vi.fn(),
    updateBodyMeasurement: vi.fn(),
    deleteBodyMeasurement: vi.fn(),
  };
});

const manual = {
  user_id: "user-1", recorded_at: "2027-01-01", weight_kg: 82.4,
  body_fat_percent: 16.5, muscle_mass_kg: 41.2, source: "manual",
};

beforeEach(() => {
  vi.mocked(listBodyMeasurements).mockResolvedValue([manual]);
  vi.mocked(listExerciseSessions).mockResolvedValue([]);
  vi.mocked(updateBodyMeasurement).mockResolvedValue(undefined);
  vi.mocked(deleteBodyMeasurement).mockResolvedValue(undefined);
});
afterEach(cleanup);

describe("tiroir du journal santé", () => {
  it("affiche la provenance et enregistre une modification", async () => {
    const changed = vi.fn().mockResolvedValue(undefined);
    render(<BodyHistoryDrawer userId="user-1" allowedSources={[]} onChanged={changed} />);
    fireEvent.click(screen.getByRole("button", { name: "Ouvrir le journal des pesées et séances" }));
    expect(await screen.findByText("Saisie manuelle")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Modifier la pesée du/ }));
    fireEvent.change(screen.getByLabelText("Poids (kg)"), { target: { value: "83,1" } });
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer" }));
    await waitFor(() => expect(updateBodyMeasurement).toHaveBeenCalledWith("user-1", "2027-01-01", expect.objectContaining({ weight_kg: 83.1 })));
    expect(changed).toHaveBeenCalled();
  });

  it("demande confirmation avant de supprimer", async () => {
    render(<BodyHistoryDrawer userId="user-1" allowedSources={[]} onChanged={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Ouvrir le journal des pesées et séances" }));
    fireEvent.click(await screen.findByRole("button", { name: /Supprimer la pesée du/ }));
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Supprimer" }));
    await waitFor(() => expect(deleteBodyMeasurement).toHaveBeenCalledWith("user-1", "2027-01-01"));
  });
});
