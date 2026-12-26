import { describe, expect, it, vi } from "vitest";
import { buildCatalogSearch, hasDownloadedCatalogs } from "./foodCatalogDb";

describe("buildCatalogSearch", () => {
  it("ignore les accents et exige chaque mot partiel", () => {
    const s = buildCatalogSearch("Pâtes  complèt", 8)!;
    expect(s.params).toEqual(["%pates%", "%complet%", "%Pâtes  complèt%", "FR", 8]);
    expect(s.sql).toContain("((f.aliases LIKE ? AND f.aliases LIKE ?) OR f.name LIKE ?)");
  });
  it("renvoie null pour une recherche vide", () => {
    expect(buildCatalogSearch("  %", 8)).toBeNull();
  });
});

vi.mock("./sqlite-client", () => ({ queryLocalRows: vi.fn() }));
import { queryLocalRows } from "./sqlite-client";
import { Capacitor } from "@capacitor/core";
describe("catalogue availability", () => {
  it("does not require SQLite on the web", async () => {
    vi.spyOn(Capacitor, "getPlatform").mockReturnValue("web");
    expect(await hasDownloadedCatalogs()).toBe(false);
  });
  it("checks actual Android rows, empty tables and read errors", async () => {
    vi.spyOn(Capacitor, "getPlatform").mockReturnValue("android");
    vi.mocked(queryLocalRows).mockResolvedValue([{ value: 1 }]);
    expect(await hasDownloadedCatalogs()).toBe(true);
    expect(queryLocalRows).toHaveBeenCalledWith("SELECT 1 FROM food_reference_catalog LIMIT 1");
    vi.mocked(queryLocalRows).mockResolvedValue([]);
    expect(await hasDownloadedCatalogs()).toBe(false);
    vi.mocked(queryLocalRows).mockRejectedValue(new Error("SQLite unavailable"));
    expect(await hasDownloadedCatalogs()).toBe(false);
    vi.restoreAllMocks();
  });
});
