import React, { useCallback, useEffect, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { App } from "@capacitor/app";
import { RefreshCw, Utensils } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import {
  isNutritionWriterAvailable,
  hasNutritionWritePermission,
  requestNutritionWritePermission,
  isNutritionSyncEnabled,
  setNutritionSyncEnabled,
} from "@/services/nutritionWriter";
import { Button } from "@/components/ui/button";
import { cleanResyncNutrition } from "@/services/healthConnectReconciler";
import { useToast } from "@/hooks/use-toast";

type Status = "granted" | "denied" | "unknown" | "unavailable";
const STATUS_META = { granted: { label: "Accordée" }, denied: { label: "Refusée" }, unknown: { label: "À vérifier" }, unavailable: { label: "Web / indisponible" } };

const HealthNutritionSettings: React.FC = () => {
  const { toast } = useToast();
  const isNative = Capacitor.isNativePlatform();
  const [nutriWrite, setNutriWrite] = useState<Status>(isNative ? "unknown" : "unavailable");
  const [nutriSync, setNutriSync] = useState<boolean>(isNutritionSyncEnabled());
  const [cleaning, setCleaning] = useState(false);

  const cleanDuplicates = async () => {
    if (!window.confirm("Supprimer les repas NutriScan de Santé Connect (12 derniers mois) puis les renvoyer depuis l'application ?")) return;
    setCleaning(true);
    try {
      await cleanResyncNutrition(365);
      toast({ title: "Doublons supprimés", description: "Les repas ont été renvoyés une seule fois." });
    } catch (e) {
      toast({ title: "Nettoyage impossible", description: (e as Error)?.message, variant: "destructive" });
    } finally {
      setCleaning(false);
    }
  };

  const refresh = useCallback(async () => {
    if (!isNative) return;
    try {
      if (!(await isNutritionWriterAvailable())) setNutriWrite("unavailable");
      else setNutriWrite((await hasNutritionWritePermission()) ? "granted" : "denied");
    } catch { setNutriWrite("unknown"); }
    setNutriSync(isNutritionSyncEnabled());
  }, [isNative]);
  useEffect(() => {
    void refresh();
    const visible = () => { if (document.visibilityState === "visible") void refresh(); };
    document.addEventListener("visibilitychange", visible);
    const listener = isNative ? App.addListener("appStateChange", state => { if (state.isActive) void refresh(); }) : null;
    return () => {
      document.removeEventListener("visibilitychange", visible);
      void listener?.then(handle => handle.remove());
    };
  }, [refresh, isNative]);
  const requestNutritionWrite = async () => {
    try {
      const ok = await requestNutritionWritePermission();
      setNutriWrite(ok ? "granted" : "denied");
      if (ok) {
        setNutritionSyncEnabled(true);
        setNutriSync(true);
        toast({ title: "Écriture nutrition activée", description: "Tes repas seront envoyés vers Santé Connect." });
      } else {
        toast({ title: "Autorisation d'écriture refusée", variant: "destructive" });
      }
    } catch (e: any) {
      toast({ title: "Santé Connect indisponible", description: e?.message, variant: "destructive" });
    }
  };

  const toggleNutriSync = async (next: boolean) => {
    if (next && nutriWrite !== "granted") {
      await requestNutritionWrite();
      return;
    }
    setNutritionSyncEnabled(next);
    setNutriSync(next);
  };

  return (
    <section aria-label="Données écrites dans Santé Connect">
      <h3 className="font-semibold text-sm">Données écrites · repas</h3>
      <div className="flex items-center gap-3 p-3 mt-2 rounded-xl bg-muted/50">
        <Utensils className="w-4 h-4 text-primary shrink-0" />
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold truncate">Écrire la nutrition dans Santé Connect</p>
          <p className="text-[11px] text-muted-foreground">
            Envoie calories, macros et micronutriments de chaque repas ({STATUS_META[nutriWrite].label})
          </p>
        </div>
        <Switch
          checked={nutriSync && nutriWrite === "granted"}
          onCheckedChange={(v) => void toggleNutriSync(v)}
          disabled={!isNative}
          aria-label="Activer l'écriture nutrition dans Santé Connect"
        />
      </div>

      {isNative && nutriSync && nutriWrite === "granted" && (
        <Button variant="outline" className="w-full mt-2 rounded-xl" onClick={() => void cleanDuplicates()} disabled={cleaning}>
          <RefreshCw className={`w-4 h-4 mr-2 ${cleaning ? "animate-spin" : ""}`} />
          {cleaning ? "Nettoyage en cours…" : "Nettoyer les doublons Santé Connect"}
        </Button>
      )}

    </section>
  );
};
export default HealthNutritionSettings;
