import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import BodyChartsManager from "./BodyChartsManager";
import { defaultBodyCharts } from "@/lib/body-charts";
vi.mock("./CustomChartsManager", () => ({ CHART_COLORS: [{ name: "Cyan", value: "#06B6D4" }] }));
afterEach(cleanup);
describe("body charts editor", () => {
  it("saves display settings only on explicit confirmation", async () => {
    const save = vi.fn().mockResolvedValue(true);
    render(<BodyChartsManager charts={defaultBodyCharts()} onSave={save} />);
    fireEvent.click(screen.getByRole("button", { name: "Personnaliser" }));
    fireEvent.click(screen.getByRole("button", { name: "Modifier Masse Grasse" }));
    fireEvent.click(screen.getByRole("button", { name: "Barres" }));
    fireEvent.click(screen.getByRole("button", { name: "Cyan" }));
    fireEvent.click(screen.getByRole("switch", { name: "Afficher ce graphique" }));
    expect(save).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer" }));
    await waitFor(() => expect(save).toHaveBeenCalledWith(expect.arrayContaining([expect.objectContaining({ key: "bodyFat", hidden: true, chart_type: "bar", color: "#06B6D4" })])));
  });
  it("discards cancelled edits and keeps the editor open on failed save", async () => {
    const save = vi.fn().mockResolvedValue(false);
    render(<BodyChartsManager charts={defaultBodyCharts()} onSave={save} />);
    fireEvent.click(screen.getByRole("button", { name: "Personnaliser" }));
    fireEvent.click(screen.getByRole("button", { name: "Barres" }));
    fireEvent.click(screen.getByRole("button", { name: "Annuler" }));
    expect(save).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Personnaliser" }));
    expect(screen.getByRole("button", { name: "Courbe" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer" }));
    await waitFor(() => expect(save).toHaveBeenCalled());
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });
});
