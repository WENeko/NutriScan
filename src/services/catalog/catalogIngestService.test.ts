import { beforeEach, describe, expect, it, vi } from "vitest";
import { syncCatalogSources } from "./catalogIngestService";

vi.mock("@/services/local-db/sqlite-client", () => ({
  queryLocalRows: vi.fn(async (sql: string) => {
    if (sql.startsWith("PRAGMA")) return [{ name: "source_id" }];
    if (sql.includes("food_catalog_country")) return [{ country: "FR" }];
    return [];
  }),
  executeLocalSql: vi.fn(async () => undefined),
}));

vi.mock("@/services/hybrid/foodReferenceTable", () => ({
  normalizeName: (value: string) => value.toLowerCase(),
}));

const item = {
  id: "off-ch-1",
  source: "off",
  name: "Fromage suisse",
  per100: { "energy-kcal": 380, proteins: 25, carbohydrates: 1, fat: 30 },
};

const chunk = (code: string) => ({
  file: `off-${code.toLowerCase()}.json.gz`,
  url: `https://catalog.test/off-${code.toLowerCase()}.json.gz`,
  sha256: `sha-${code}`,
  bytes: 100,
  count: 1,
});

const manifest = {
  schemaVersion: 1,
  generatedAt: "2026-12-23T00:00:00Z",
  sources: {
    off: {
      name: "Open Food Facts",
      source: "off",
      revision: "global-1",
      count: 2,
      chunks: [],
      countries: (["FR", "CH"] as const).map((code) => ({
        code,
        name: code,
        count: 1,
        revision: `rev-${code}`,
        revisedAt: "2026-12-23T00:00:00Z",
        chunks: [chunk(code)],
      })),
    },
  },
};

function mockFetch() {
  const fetchMock = vi.fn(async (url: string) => ({
    ok: true,
    body: null,
    json: async () => url.endsWith("catalogs.json") ? manifest : [item],
  }));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

describe("syncCatalogSources", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
  });

  it("ne télécharge que le nouveau pays quand la France est déjà à jour", async () => {
    localStorage.setItem("nutriscan_catalog_rev_off", "global-1");
    const fetchMock = mockFetch();

    await syncCatalogSources(["off"], undefined, ["FR", "CH"]);

    const urls = fetchMock.mock.calls.map(([url]) => url);
    expect(urls).not.toContain("https://catalog.test/off-fr.json.gz");
    expect(urls).toContain("https://catalog.test/off-ch.json.gz");
    expect(localStorage.getItem("nutriscan_catalog_rev_off_FR")).toBe("rev-FR");
    expect(localStorage.getItem("nutriscan_catalog_rev_off_CH")).toBe("rev-CH");
  });

  it("reprend après les morceaux déjà terminés", async () => {
    localStorage.setItem("nutriscan_catalog_chunks_off_CH_rev-CH", JSON.stringify(["sha-CH"]));
    const fetchMock = mockFetch();

    await syncCatalogSources(["off"], undefined, "CH");

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toContain("catalogs.json");
  });
});
