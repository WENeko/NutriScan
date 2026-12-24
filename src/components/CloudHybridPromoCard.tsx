import { useState } from "react";
import { Capacitor } from "@capacitor/core";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Cloud, Loader2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cloudRepository } from "@/services/local-db/cloud-repository";
import { getLocalCatalogStats, type CatalogStorageStats } from "@/services/catalog/catalogIngestService";
import { loadAiAccess } from "@/lib/aiAccess";

async function readConfig(userId: string) {
  const { data, error } = await cloudRepository.from("profiles")
    .select("routing_config").eq("user_id", userId).maybeSingle();
  if (error) throw error;
  if (!data) throw new Error("Profil indisponible. Réessayez.");
  return (data.routing_config ?? {}) as Record<string, unknown>;
}

export default function CloudHybridPromoCard({ userId, onOpenCatalogs }: {
  userId: string;
  onOpenCatalogs: () => void;
}) {
  const [dismissed, setDismissed] = useState(false);
  const supportsCatalogs = Capacitor.getPlatform() === "android";
  const client = useQueryClient();
  const queryKey = ["cloud-hybrid-promo", userId];
  const { data, isError } = useQuery({
    queryKey,
    enabled: Boolean(userId),
    queryFn: async () => {
      const [config, stats] = await Promise.all([readConfig(userId), supportsCatalogs ? getLocalCatalogStats() : Promise.resolve({} as Record<string, CatalogStorageStats>)]);
      return { config, hasCatalogs: Object.values(stats).some((s) => s.count > 0) };
    },
  });
  const activate = useMutation({
    mutationFn: async () => {
      // Relire au clic pour conserver les modèles et la cascade les plus récents.
      const current = await readConfig(userId);
      const { error } = await cloudRepository.from("profiles")
        .update({ routing_config: { ...current, cloud_hybrid: true } as any }).eq("user_id", userId);
      if (error) throw error;
    },
    onSuccess: () => {
      client.setQueryData(queryKey, (previous: typeof data) => previous && ({
        ...previous, config: { ...previous.config, cloud_hybrid: true },
      }));
      void loadAiAccess(userId);
    },
  });

  const hidden = dismissed || Boolean(data?.config.cloud_hybrid) || (!data && !isError);
  return (
    <section hidden={hidden} aria-label="Découvrir le mode hybride cloud" className="relative rounded-2xl border border-primary/25 bg-primary/5 p-4 space-y-3">
      <button type="button" aria-label="Masquer la suggestion pour cette visite" onClick={() => setDismissed(true)} className="absolute right-2 top-2 p-2 text-muted-foreground rounded-full focus-visible:outline-primary">
        <X className="h-4 w-4" />
      </button>
      <div className="flex items-start gap-3 pr-7">
        <Cloud className="h-5 w-5 shrink-0 text-primary mt-0.5" />
        <div className="space-y-1">
          <h2 className="text-sm font-semibold">Découvrez le mode hybride cloud</h2>
          <p className="text-xs text-muted-foreground">L’IA identifie les aliments et estime les portions. Les valeurs nutritionnelles proviennent de votre bibliothèque et des catalogues téléchargés, pas de chiffres inventés par l’IA.</p>
        </div>
      </div>
      {isError ? <p role="alert" className="text-xs text-destructive">Impossible de vérifier vos réglages ou catalogues.</p> : !supportsCatalogs ? <p className="text-xs text-muted-foreground">Les catalogues locaux sont disponibles dans l’application Android. Retrouvez-y ce mode et téléchargez les bases utiles.</p> : data ? <>
        <p className="text-xs text-muted-foreground">{data.hasCatalogs
          ? "Vos catalogues sont prêts. Vos modèles et leur ordre restent inchangés."
          : "Téléchargez d’abord les catalogues utiles et les pays de votre choix. Une connexion reste nécessaire pour l’IA."}</p>
        <Button size="sm" disabled={activate.isPending} onClick={() => data.hasCatalogs ? activate.mutate() : onOpenCatalogs()}>
          {activate.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          {data.hasCatalogs ? "Activer le mode hybride cloud" : "Télécharger les catalogues"}
        </Button>
      </> : null}
      {isError && <Button size="sm" variant="outline" onClick={() => void client.invalidateQueries({ queryKey })}>Réessayer</Button>}
      {activate.isError && <p role="alert" className="text-xs text-destructive">Activation non enregistrée. Réessayez.</p>}
    </section>
  );
}