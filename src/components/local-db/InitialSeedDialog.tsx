import React, { useState, useEffect } from "react";
import { Preferences } from "@capacitor/preferences";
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
import { runInitialSeed, SeedProgress } from "@/services/local-db/seed-service";
import { Database, CheckCircle2, AlertCircle, Loader2 } from "lucide-react";

const SEED_COMPLETED_KEY = "nutriscan_local_seed_completed";

export function InitialSeedDialog() {
  const [isOpen, setIsOpen] = useState(false);
  const [isRunning, setIsRunning] = useState(false);
  const [progress, setProgress] = useState<SeedProgress | null>(null);
  const [finalStats, setFinalStats] = useState<Record<string, number> | null>(null);

  useEffect(() => {
    async function checkStatus() {
      const { value } = await Preferences.get({ key: SEED_COMPLETED_KEY });
      if (value !== "true") {
        setIsOpen(true);
      }
    }
    void checkStatus();
  }, []);

  const handleStartSeed = async () => {
    setIsRunning(true);
    const result = await runInitialSeed((p) => setProgress(p));
    setIsRunning(false);

    if (result.success) {
      setFinalStats(result.stats);
      await Preferences.set({ key: SEED_COMPLETED_KEY, value: "true" });
    }
  };

  const handleClose = () => {
    setIsOpen(false);
  };

  const percent = progress ? Math.round((progress.progress / progress.total) * 100) : 0;

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !isRunning && setIsOpen(open)}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <div className="flex items-center gap-2 text-primary mb-1">
            <Database className="h-5 w-5" />
            <DialogTitle>Passage au stockage local</DialogTitle>
          </div>
          <DialogDescription>
            NutriScan évolue vers un stockage 100 % sur votre appareil (SQLite). Vos repas, pesées et photos vont être rapatriés pour un fonctionnement instantané et hors-ligne.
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
            <Button
              onClick={handleStartSeed}
              disabled={isRunning}
              className="w-full gap-2"
            >
              {isRunning && <Loader2 className="h-4 w-4 animate-spin" />}
              {isRunning ? "Rapatriement en cours..." : "Démarrer le rapatriement"}
            </Button>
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
