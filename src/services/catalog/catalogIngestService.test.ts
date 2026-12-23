import { beforeEach, describe, expect, it, vi } from "vitest";
import { syncCatalogSources } from "./catalogIngestService";
import { executeLocalSql, queryLocalRows } from "@/services/local-db/sqlite-client";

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

describe("conservation des catalogues au démarrage", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    vi.mocked(queryLocalRows).mockImplementation(async (sql: string) => {
      if (sql.startsWith("PRAGMA")) return [{ name: "source_id" }];
      return [];
    });
  });

  it("conserve les fiches et pays après deux démarrages à froid", async () => {
    const rows = [{ source_id: 6, count: 42, bytes: 4096 }];
    vi.mocked(queryLocalRows).mockImplementation(async (sql: string) => {
      if (sql.startsWith("PRAGMA")) return [{ NAME: "SOURCE_ID" }];
      if (sql.includes("GROUP BY source_id")) return rows;
      if (sql.includes("SELECT DISTINCT country")) return [{ country: "FR" }];
      return [];
    });
    for (let startup = 0; startup < 2; startup++) {
      vi.resetModules();
      const service = await import("./catalogIngestService");
      expect(await service.getLocalCatalogStats()).toEqual({ off: { count: 42, sizeBytes: 4096 } });
      expect(await service.getInstalledOffCountries()).toEqual(["FR"]);
    }
    expect(vi.mocked(executeLocalSql).mock.calls.every(([sql]) => !/DROP|DELETE|REPLACE/i.test(sql))).toBe(true);
  });

  it("vérifie une réponse ambiguë sans détruire la table", async () => {
    vi.mocked(queryLocalRows).mockResolvedValue([{ unexpected: "source_id" }]);
    const service = await import("./catalogIngestService");
    await service.ensureCompactCatalogSchema();
    expect(queryLocalRows).toHaveBeenCalledWith(expect.stringContaining("SELECT source_id"));
    expect(vi.mocked(executeLocalSql).mock.calls.every(([sql]) => !/DROP|DELETE/i.test(sql))).toBe(true);
  });

  it("préserve un ancien schéma et permet une nouvelle tentative après erreur", async () => {
    vi.mocked(queryLocalRows).mockImplementation(async (sql: string) => {
      if (sql.startsWith("PRAGMA")) return [{ name: "source" }];
      throw new Error("no such column: source_id");
    });
    const service = await import("./catalogIngestService");
    await expect(service.ensureCompactCatalogSchema()).rejects.toThrow("source_id");
    expect(executeLocalSql).not.toHaveBeenCalled();
    vi.mocked(queryLocalRows).mockResolvedValue([{ name: "source_id" }]);
    await expect(service.ensureCompactCatalogSchema()).resolves.toBeUndefined();
  });

  it("remonte les erreurs de statistiques au lieu de masquer les catalogues", async () => {
    vi.mocked(queryLocalRows).mockImplementation(async (sql: string) => {
      if (sql.startsWith("PRAGMA")) return [{ name: "source_id" }];
      throw new Error("lecture indisponible");
    });
    const service = await import("./catalogIngestService");
    await expect(service.getLocalCatalogStats()).rejects.toThrow("lecture indisponible");
    await expect(service.getInstalledOffCountries()).rejects.toThrow("lecture indisponible");
  });

  it("crée les tables manquantes sans effacer de données", async () => {
    vi.mocked(queryLocalRows).mockResolvedValue([]);
    const service = await import("./catalogIngestService");
    await service.ensureCompactCatalogSchema();
    expect(executeLocalSql).toHaveBeenCalledWith(expect.stringContaining("CREATE TABLE IF NOT EXISTS food_reference_catalog"));
    expect(executeLocalSql).toHaveBeenCalledWith(expect.stringContaining("CREATE TABLE IF NOT EXISTS food_catalog_country"));
  });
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
    vi.mocked(queryLocalRows).mockImplementation(async (sql: string) => {
      if (sql.startsWith("PRAGMA")) return [{ name: "source_id" }];
      if (sql.includes("food_catalog_country")) return [{ country: "FR" }];
      return [];
    });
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
