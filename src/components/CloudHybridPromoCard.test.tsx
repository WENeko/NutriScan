import { beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import CloudHybridPromoCard from "./CloudHybridPromoCard";

const mocks = vi.hoisted(() => ({ read: vi.fn(), update: vi.fn(), stats: vi.fn(), access: vi.fn() }));
vi.mock("@capacitor/core", () => ({ Capacitor: { getPlatform: () => "android" } }));
vi.mock("@/services/local-db/cloud-repository", () => ({ cloudRepository: {
  from: () => ({
    select: () => ({ eq: () => ({ maybeSingle: mocks.read }) }),
    update: (value: unknown) => ({ eq: () => mocks.update(value) }),
  }),
} }));
vi.mock("@/services/catalog/catalogIngestService", () => ({ getLocalCatalogStats: mocks.stats }));
vi.mock("@/lib/aiAccess", () => ({ loadAiAccess: mocks.access }));

function mount() {
  const onOpenCatalogs = vi.fn();
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: {
    queries: { retry: false }, mutations: { retry: false },
  } })}><CloudHybridPromoCard userId="disposable-test" onOpenCatalogs={onOpenCatalogs} /></QueryClientProvider>);
  return onOpenCatalogs;
}

describe("promotion hybride cloud", () => {
  beforeEach(() => {
    cleanup();
    vi.resetAllMocks();
    mocks.read.mockResolvedValue({ data: { routing_config: { cloud_hybrid: false } }, error: null });
    mocks.stats.mockResolvedValue({ ciqual: { count: 10 } });
    mocks.update.mockResolvedValue({ error: null });
  });
  it("ouvre les catalogues sans activer si aucun catalogue n’est installé", async () => {
    mocks.stats.mockResolvedValue({});
    const open = mount();
    fireEvent.click(await screen.findByRole("button", { name: "Télécharger les catalogues" }));
    expect(open).toHaveBeenCalledOnce();
    expect(mocks.update).not.toHaveBeenCalled();
  });
  it("active en conservant la configuration relue au clic et masque la carte", async () => {
    const current = { cloud_hybrid: false, hybrid: true, enabled: true, models: { google: ["flash"] }, photo: [{ type: "byok", providerId: "google" }] };
    mocks.read.mockResolvedValueOnce({ data: { routing_config: {} }, error: null })
      .mockResolvedValueOnce({ data: { routing_config: current }, error: null });
    mount();
    fireEvent.click(await screen.findByRole("button", { name: "Activer le mode hybride cloud" }));
    await waitFor(() => expect(mocks.update).toHaveBeenCalledWith({ routing_config: { ...current, cloud_hybrid: true } }));
    await waitFor(() => expect(screen.queryByRole("region")).not.toBeInTheDocument());
  });
  it("ne propose rien lorsque le mode est déjà actif", async () => {
    mocks.read.mockResolvedValue({ data: { routing_config: { cloud_hybrid: true } }, error: null });
    mount();
    await waitFor(() => expect(mocks.stats).toHaveBeenCalled());
    expect(screen.queryByRole("region")).not.toBeInTheDocument();
  });
  it("conserve la proposition et signale un échec de sauvegarde", async () => {
    mocks.update.mockResolvedValue({ error: new Error("test") });
    mount();
    fireEvent.click(await screen.findByRole("button", { name: "Activer le mode hybride cloud" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Activation non enregistrée");
    expect(screen.getByRole("region")).toBeInTheDocument();
  });
  it("masque la proposition pour cette visite sans écrire de réglage", async () => {
    mount();
    fireEvent.click(await screen.findByRole("button", { name: "Masquer la suggestion pour cette visite" }));
    expect(screen.queryByRole("region")).not.toBeInTheDocument();
    expect(mocks.update).not.toHaveBeenCalled();
  });
  it("ne propose pas d’activation si la lecture échoue", async () => {
    mocks.stats.mockRejectedValue(new Error("indisponible"));
    mount();
    expect(await screen.findByRole("alert")).toHaveTextContent("Impossible de vérifier");
    expect(screen.queryByRole("button", { name: "Activer le mode hybride cloud" })).not.toBeInTheDocument();
  });
});