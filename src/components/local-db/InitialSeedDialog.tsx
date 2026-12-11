import React, { useState, useEffect, useRef } from "react";
import { Preferences } from "@capacitor/preferences";
import { Capacitor } from "@capacitor/core";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { runInitialSeed, SeedProgress, SEED_COMPLETED_KEY } from "@/services/local-db/seed-service";
import { localDb } from "@/services/local-db/sqlite-client";
import { runInitialSeed, SeedProgress, SEED_COMPLETED_KEY } from "@/services/local-db/seed-service";
import { Database, CheckCircle2, AlertCircle, Loader2 } from "lucide-react";

export function InitialSeedDialog({ userId }: { userId: string | null }) {
  const [isOpen, setIsOpen] = useState(false);
  const [isRunning, setIsRunning] = useState(false);
  const [progress, setProgress] = useState<SeedProgress | null>(null);
  const [finalStats, setFinalStats] = useState<Record<string, number> | null>(null);
  const starting = useRef(false);

  const handleStartSeed = async () => {
    if (!userId || Capacitor.getPlatform() !== "android" || starting.current) return;
    starting.current = true;
    setFinalStats(null);
    const result = await runInitialSeed(setProgress);
    starting.current = false;
    setIsRunning(false);
    if (result.success) {
      const hasImportedData = (result.stats.meals + result.stats.photos + result.stats.bodyMeasurements + result.stats.goals) > 0;
      if (hasImportedData) {
        setIsOpen(true);
        setFinalStats(result.stats);
      } else {
        setIsOpen(false);
      }
    } else {
      setIsOpen(true);
      setProgress((previous) => previous?.error ? previous : {
        phase: "Transfert interrompu", progress: 0, total: 1, isComplete: false,
        error: "Le transfert est incomplet. Vos données cloud sont conservées ; vous pouvez réessayer.",
      });
    }
  };

  useEffect(() => {
    if (!userId || Capacitor.getPlatform() !== "android") return;
    let active = true;
    const checkStatus = async () => {
      const { value } = await Preferences.get({ key: `${SEED_COMPLETED_KEY}:${userId}` });
      if (value === "true") return;

      try {
        const rows = await localDb.query<{ count: number }>(
          "SELECT count(*) as count FROM local_cloud_rows WHERE user_id = ?",
          [userId]
        );
        if ((rows[0]?.count ?? 0) > 0) {
          await Preferences.set({ key: `${SEED_COMPLETED_KEY}:${userId}`, value: "true" });
          return;
        }
      } catch {}

      if (active) void handleStartSeed();
    };
    void checkStatus();
    return () => { active = false; };
  }, [userId]);


  const handleClose = () => {
    setIsOpen(false);
  };

  const percent = progress ? Math.round((progress.progress / progress.total) * 100) : 0;

  return (
    <Dialog open={isOpen} onOpenChange={setIsOpen}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <div className="flex items-center gap-2 text-primary mb-1">
            <Database className="h-5 w-5" />
            <DialogTitle>Passage au stockage local</DialogTitle>
          </div>
          <DialogDescription>
            NutriScan évolue vers un stockage 100 % sur votre appareil (SQLite). Vos données et photos sont copiées sur cet appareil. Pendant cette étape, l’application continue de lire vos données cloud.
          </DialogDescription>
        </DialogHeader>

        <div className="py-4 space-y-4">
          {isRunning && progress && (
            <div className="space-y-2">
              <div className="flex justify-between text-xs text-muted-foreground">
                <span>{progress.phase}</span>
                <span>{percent}%</span>
              </div>
              <Progress value={percent} className="h-2" />
            </div>
          )}

          {progress?.error && (
            <div className="flex items-center gap-2 p-3 text-xs bg-destructive/10 text-destructive rounded-lg">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{progress.error}</span>
            </div>
          )}

          {finalStats && (
            <div className="p-3 bg-primary/10 rounded-lg space-y-1.5 text-xs text-primary">
              <div className="flex items-center gap-1.5 font-medium">
                <CheckCircle2 className="h-4 w-4" />
                <span>Rapatriement local terminé avec succès !</span>
              </div>
              <ul className="list-disc list-inside text-muted-foreground pl-1 space-y-0.5">
                <li>{finalStats.meals} repas synchronisés</li>
                <li>{finalStats.photos} photos stockées localement</li>
                <li>{finalStats.bodyMeasurements} pesées et mesures corporelles</li>
                <li>{finalStats.goals} cibles nutritionnelles</li>
              </ul>
            </div>
          )}
        </div>

        <DialogFooter className="flex flex-col sm:flex-row gap-2">
          {!finalStats ? (
            <>
              <Button
                onClick={handleStartSeed}
                disabled={isRunning}
                className="w-full gap-2"
              >
                {isRunning && <Loader2 className="h-4 w-4 animate-spin" />}
                {isRunning ? "Rapatriement en cours..." : "Démarrer le rapatriement"}
              </Button>
              {isRunning && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={handleClose}
                  className="w-full text-muted-foreground"
                >
                  Continuer en arrière-plan
                </Button>
              )}
            </>
          ) : (
            <Button onClick={handleClose} className="w-full">
              Terminer et continuer
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
