import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fetchCatalogRevisionManifest } from "@/services/catalog/catalogIngestService";
import {
  CATALOG_UPDATE_CHECK_INTERVAL_MS,
  checkCatalogRevisions,
  getOutdatedCatalogSources,
} from "./catalogUpdateCheck";

vi.mock("@/services/catalog/catalogIngestService", () => ({
  fetchCatalogRevisionManifest: vi.fn(),
}));

const manifest = {
  schemaVersion: 1,
  generatedAt: "2026-12-01T00:00:00.000Z",
  sources: {
    ciqual: { revision: "new-ciqual", checkedAt: "2026-12-01T00:00:00.000Z" },
    usda: { revision: "same-usda", checkedAt: "2026-12-01T00:00:00.000Z" },
    off: { revision: "new-off", checkedAt: "2026-12-01T00:00:00.000Z" },
  },
};

describe("catalogue revision checks", () => {
  const storageValues = new Map<string, string>();
  const testStorage: Storage = {
    get length() { return storageValues.size; },
    getItem: (key: string) => storageValues.get(key) ?? null,
    setItem: (key: string, value: string) => { storageValues.set(key, value); },
    key: (index: number) => Array.from(storageValues.keys())[index] ?? null,
    removeItem: (key: string) => { storageValues.delete(key); },
    clear: () => storageValues.clear(),
  };

  beforeEach(() => {
    storageValues.clear();
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      value: testStorage,
    });
    vi.mocked(fetchCatalogRevisionManifest).mockReset();
  });
  afterEach(() => vi.restoreAllMocks());

  it("only flags installed sources whose revision differs", () => {
    localStorage.setItem("nutriscan_catalog_rev_ciqual", "old-ciqual");
    localStorage.setItem("nutriscan_catalog_rev_usda", "same-usda");
    expect(getOutdatedCatalogSources(manifest)).toEqual(["ciqual"]);
  });

  it("fetches and stores the compact manifest, then reuses it for 24 hours", async () => {
    localStorage.setItem("nutriscan_catalog_rev_ciqual", "old-ciqual");
    vi.mocked(fetchCatalogRevisionManifest).mockResolvedValue(manifest);

    await expect(checkCatalogRevisions(1_000)).resolves.toEqual(["ciqual"]);
    expect(localStorage.getItem("nutriscan_catalog_update_checked_at")).toBe("1000");

    await expect(
      checkCatalogRevisions(1_000 + CATALOG_UPDATE_CHECK_INTERVAL_MS - 1),
    ).resolves.toEqual(["ciqual"]);
    expect(fetchCatalogRevisionManifest).toHaveBeenCalledTimes(1);
  });

  it("checks again at the 24-hour boundary", async () => {
    localStorage.setItem("nutriscan_catalog_update_checked_at", "1000");
    localStorage.setItem("nutriscan_catalog_update_manifest", JSON.stringify(manifest));
    vi.mocked(fetchCatalogRevisionManifest).mockResolvedValue(manifest);

    await checkCatalogRevisions(1_000 + CATALOG_UPDATE_CHECK_INTERVAL_MS);
    expect(fetchCatalogRevisionManifest).toHaveBeenCalledTimes(1);
  });

  it("does not flag revisions if the remote source is not installed locally", async () => {
    vi.mocked(fetchCatalogRevisionManifest).mockResolvedValue(manifest);
    await expect(checkCatalogRevisions(5_000)).resolves.toEqual([]);
  });
});
