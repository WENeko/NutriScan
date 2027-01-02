import React, { useCallback, useEffect, useState } from "react";
import { format, parseISO } from "date-fns";
import { fr } from "date-fns/locale";
import { Dumbbell, History, Loader2, Pencil, Scale, Trash2, X } from "lucide-react";
import { HealthConnectIcon } from "@/components/HealthConnectIcon";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Drawer, DrawerClose, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle, DrawerTrigger } from "@/components/ui/drawer";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { toast } from "@/hooks/use-toast";
import {
  deleteBodyMeasurement,
  exerciseSourceLabel,
  listBodyMeasurements,
  listExerciseSessions,
  parseBodyMeasurementDraft,
  sessionDurationMinutes,
  updateBodyMeasurement,
  type BodyMeasurement,
  type BodyMeasurementDraft,
} from "@/services/body-history";
import type { ExerciseSession } from "@/services/training-days";

const EMPTY_DRAFT: BodyMeasurementDraft = { weight: "", bodyFat: "", muscleMass: "" };
const numberFormat = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 });
const displayNumber = (value: number) => numberFormat.format(value);
const measurementDate = (date: string) => format(parseISO(date), "EEEE d MMMM yyyy", { locale: fr });

function draftFromMeasurement(row: BodyMeasurement): BodyMeasurementDraft {
  return {
    weight: row.weight_kg == null ? "" : String(row.weight_kg),
    bodyFat: row.body_fat_percent == null ? "" : String(row.body_fat_percent),
    muscleMass: row.muscle_mass_kg == null ? "" : String(row.muscle_mass_kg),
  };
}

interface Props {
  userId: string;
  allowedSources: string[];
  onChanged: () => void | Promise<void>;
}

export default function BodyHistoryDrawer({ userId, allowedSources, onChanged }: Props) {
  const [open, setOpen] = useState(false);
  const [measurements, setMeasurements] = useState<BodyMeasurement[]>([]);
  const [sessions, setSessions] = useState<ExerciseSession[]>([]);
  const [loading, setLoading] = useState(false);
  const [measurementsError, setMeasurementsError] = useState(false);
  const [sessionsError, setSessionsError] = useState(false);
  const [editing, setEditing] = useState<BodyMeasurement | null>(null);
  const [deleting, setDeleting] = useState<BodyMeasurement | null>(null);
  const [draft, setDraft] = useState<BodyMeasurementDraft>(EMPTY_DRAFT);
  const [busy, setBusy] = useState(false);
  const sourcesKey = allowedSources.join("|");

  const load = useCallback(async () => {
    setLoading(true);
    const sources = sourcesKey ? sourcesKey.split("|") : [];
    const [bodyResult, sessionResult] = await Promise.allSettled([
      listBodyMeasurements(userId),
      listExerciseSessions(sources),
    ]);
    if (bodyResult.status === "fulfilled") {
      setMeasurements(bodyResult.value);
      setMeasurementsError(false);
    } else {
      setMeasurementsError(true);
    }
    if (sessionResult.status === "fulfilled") {
      setSessions(sessionResult.value);
      setSessionsError(false);
    } else {
      setSessionsError(true);
    }
    setLoading(false);
  }, [userId, sourcesKey]);

  useEffect(() => {
    if (open) void load();
  }, [open, load]);

  const refresh = async () => {
    await Promise.all([
      load(),
      Promise.resolve(onChanged()).catch(() => undefined),
    ]);
  };

  const openEditor = (row: BodyMeasurement) => {
    setDraft(draftFromMeasurement(row));
    setEditing(row);
  };

  const saveMeasurement = async () => {
    if (!editing || busy) return;
    try {
      const values = parseBodyMeasurementDraft(draft);
      setBusy(true);
      await updateBodyMeasurement(userId, editing.recorded_at, values);
      setEditing(null);
      toast({ title: "Pesée mise à jour" });
      await refresh();
    } catch (error) {
      toast({ title: "Modification impossible", description: error instanceof Error ? error.message : "Réessayez dans un instant.", variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleting || busy) return;
    try {
      setBusy(true);
      await deleteBodyMeasurement(userId, deleting.recorded_at);
      setDeleting(null);
      toast({ title: "Pesée supprimée" });
      await refresh();
    } catch (error) {
      toast({ title: "Suppression impossible", description: error instanceof Error ? error.message : "Réessayez dans un instant.", variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Drawer open={open} onOpenChange={setOpen}>
        <DrawerTrigger asChild>
          <Button variant="outline" size="sm" aria-label="Ouvrir le journal des pesées et séances">
            <History size={14} className="mr-1.5" />Historique
          </Button>
        </DrawerTrigger>
        <DrawerContent className="h-[88dvh] max-h-[88dvh] rounded-t-3xl">
          <DrawerHeader className="flex flex-row items-start justify-between gap-3 p-4 text-left">
            <div className="space-y-1.5">
              <DrawerTitle>Journal santé</DrawerTitle>
              <DrawerDescription>Modifiez vos pesées ou consultez les séances importées.</DrawerDescription>
            </div>
            <DrawerClose asChild>
              <Button variant="ghost" size="icon" className="h-11 w-11 shrink-0" aria-label="Fermer le journal"><X size={18} /></Button>
            </DrawerClose>
          </DrawerHeader>

          <Tabs defaultValue="weights" className="flex min-h-0 flex-1 flex-col px-4">
            <TabsList className="grid w-full shrink-0 grid-cols-2">
              <TabsTrigger value="weights" className="min-h-11"><Scale size={15} className="mr-1.5" />Pesées</TabsTrigger>
              <TabsTrigger value="sessions" className="min-h-11"><Dumbbell size={15} className="mr-1.5" />Séances</TabsTrigger>
            </TabsList>
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-6">
              <TabsContent value="weights" className="m-0 space-y-3 pt-3">
                {loading && measurements.length === 0 && <div className="flex justify-center py-10" aria-label="Chargement des pesées"><Loader2 className="animate-spin text-primary" /></div>}
                {measurementsError && (
                  <div className="rounded-xl border border-destructive/30 p-4 text-center">
                    <p className="text-sm text-muted-foreground">Impossible de charger les pesées.</p>
                    <Button variant="outline" size="sm" className="mt-3" onClick={() => void load()}>Réessayer</Button>
                  </div>
                )}
                {!loading && !measurementsError && measurements.length === 0 && <p className="py-10 text-center text-sm text-muted-foreground">Aucune pesée enregistrée.</p>}
                {measurements.map((row) => {
                  const fromHealth = row.source === "health_connect";
                  return (
                    <article key={row.recorded_at} className="rounded-2xl border bg-card p-3 shadow-sm">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold capitalize">{measurementDate(row.recorded_at)}</p>
                          <Badge variant={fromHealth ? "secondary" : "outline"} className="mt-1.5">
                            {fromHealth ? <HealthConnectIcon size={13} className="mr-1" /> : <Pencil size={12} className="mr-1" />}
                            {fromHealth ? "Santé Connect" : "Saisie manuelle"}
                          </Badge>
                        </div>
                        <div className="flex shrink-0 gap-1">
                          <Button variant="ghost" size="icon" className="h-11 w-11" aria-label={`Modifier la pesée du ${measurementDate(row.recorded_at)}`} onClick={() => openEditor(row)}><Pencil size={17} /></Button>
                          <Button variant="ghost" size="icon" className="h-11 w-11 text-destructive" aria-label={`Supprimer la pesée du ${measurementDate(row.recorded_at)}`} onClick={() => setDeleting(row)}><Trash2 size={17} /></Button>
                        </div>
                      </div>
                      <div className="mt-2 flex flex-wrap items-baseline gap-x-4 gap-y-1">
                        {row.weight_kg != null && <span className="text-xl font-bold">{displayNumber(row.weight_kg)} <span className="text-xs font-medium text-muted-foreground">kg</span></span>}
                        {row.body_fat_percent != null && <span className="text-sm">MG <strong>{displayNumber(row.body_fat_percent)} %</strong></span>}
                        {row.muscle_mass_kg != null && <span className="text-sm">MM <strong>{displayNumber(row.muscle_mass_kg)} kg</strong></span>}
                        {row.weight_kg == null && row.body_fat_percent == null && row.muscle_mass_kg == null && <span className="text-sm text-muted-foreground">Aucune valeur corporelle</span>}
                      </div>
                    </article>
                  );
                })}
                {measurements.some((row) => row.source === "health_connect") && (
                  <p className="px-1 text-xs leading-relaxed text-muted-foreground">Une pesée supprimée ou modifiée peut être réimportée si elle existe encore dans Santé Connect.</p>
                )}
              </TabsContent>

              <TabsContent value="sessions" className="m-0 space-y-3 pt-3">
                <p className="px-1 text-xs text-muted-foreground">Séances des 90 derniers jours, issues de vos applications autorisées.</p>
                {loading && sessions.length === 0 && <div className="flex justify-center py-10" aria-label="Chargement des séances"><Loader2 className="animate-spin text-primary" /></div>}
                {sessionsError && <p className="py-8 text-center text-sm text-muted-foreground">Impossible de lire les séances sur cet appareil.</p>}
                {!loading && !sessionsError && sessions.length === 0 && (
                  <p className="py-10 text-center text-sm text-muted-foreground">{allowedSources.length ? "Aucune séance importée sur cette période." : "Autorisez une application sportive dans Santé Connectée pour voir ses séances."}</p>
                )}
                {sessions.map((session) => (
                  <article key={`${session.source_package}-${session.start_time}-${session.end_time}`} className="flex gap-3 rounded-2xl border bg-card p-3 shadow-sm">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary"><Dumbbell size={19} /></div>
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold">{session.title?.trim() || "Séance de sport"}</p>
                      <p className="mt-0.5 text-xs capitalize text-muted-foreground">{format(new Date(session.start_time), "EEEE d MMMM yyyy · HH:mm", { locale: fr })}</p>
                      <div className="mt-2 flex flex-wrap gap-2 text-xs">
                        <Badge variant="secondary">{sessionDurationMinutes(session)} min</Badge>
                        <Badge variant="outline" className="max-w-full break-all">{exerciseSourceLabel(session.source_package)}</Badge>
                      </div>
                    </div>
                  </article>
                ))}
              </TabsContent>
            </div>
          </Tabs>
        </DrawerContent>
      </Drawer>

      <Dialog open={!!editing} onOpenChange={(next) => { if (!next && !busy) setEditing(null); }}>
        <DialogContent className="w-[calc(100%_-_2rem)] rounded-2xl p-5">
          <DialogHeader>
            <DialogTitle>Modifier la pesée</DialogTitle>
            <DialogDescription className="capitalize">{editing ? measurementDate(editing.recorded_at) : ""}</DialogDescription>
          </DialogHeader>
          <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); void saveMeasurement(); }}>
            <div className="space-y-2">
              <label htmlFor="history-weight" className="text-sm font-medium">Poids (kg)</label>
              <Input id="history-weight" inputMode="decimal" autoComplete="off" value={draft.weight} onChange={(event) => setDraft((current) => ({ ...current, weight: event.target.value }))} placeholder="Ex. 82,4" />
            </div>
            <div className="space-y-2">
              <label htmlFor="history-body-fat" className="text-sm font-medium">Masse grasse (%)</label>
              <Input id="history-body-fat" inputMode="decimal" autoComplete="off" value={draft.bodyFat} onChange={(event) => setDraft((current) => ({ ...current, bodyFat: event.target.value }))} placeholder="Ex. 16,5" />
            </div>
            <div className="space-y-2">
              <label htmlFor="history-muscle" className="text-sm font-medium">Masse musculaire (kg)</label>
              <Input id="history-muscle" inputMode="decimal" autoComplete="off" value={draft.muscleMass} onChange={(event) => setDraft((current) => ({ ...current, muscleMass: event.target.value }))} placeholder="Ex. 41,2" />
            </div>
            {editing?.source === "health_connect" && <p className="text-xs text-muted-foreground">La provenance Santé Connect sera conservée.</p>}
            <div className="flex gap-2">
              <Button type="button" variant="secondary" className="flex-1" disabled={busy} onClick={() => setEditing(null)}>Annuler</Button>
              <Button type="submit" className="flex-1" disabled={busy}>{busy ? "Enregistrement…" : "Enregistrer"}</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!deleting} onOpenChange={(next) => { if (!next && !busy) setDeleting(null); }}>
        <AlertDialogContent className="w-[calc(100%_-_2rem)] rounded-2xl">
          <AlertDialogHeader>
            <AlertDialogTitle>Supprimer cette pesée ?</AlertDialogTitle>
            <AlertDialogDescription>
              {deleting ? `La mesure du ${measurementDate(deleting.recorded_at)} sera supprimée de NutriScan.` : ""}
              {deleting?.source === "health_connect" ? " Elle pourra être réimportée si elle existe encore dans Santé Connect." : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="flex-col gap-2 sm:flex-row">
            <AlertDialogCancel disabled={busy} className="m-0">Annuler</AlertDialogCancel>
            <AlertDialogAction disabled={busy} className="bg-destructive text-destructive-foreground hover:bg-destructive/90" onClick={(event) => { event.preventDefault(); void confirmDelete(); }}>
              {busy ? "Suppression…" : "Supprimer"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
