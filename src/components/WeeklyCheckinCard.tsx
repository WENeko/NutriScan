import { useEffect, useState } from "react";
import { format, startOfWeek } from "date-fns";
import { ClipboardCheck, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cloudRepository as supabase } from "@/services/local-db/cloud-repository";
import { toast } from "sonner";
import { useAdaptiveTdee } from "@/components/AdaptiveTdeeCard";
import { proposeCheckin, targetStatus, detectSportArbitration } from "@/utils/weekly-checkin";
import { loadTwoWeeksSportBreakdown } from "@/services/sport-calories";

const LABELS: Record<string, string> = { cut: "perte de gras", maintain: "maintien", bulk: "prise de muscle" };

export default function WeeklyCheckinCard({ userId, weightKg, goals, onApplied, targetFat, targetMuscle, onSetTarget }: { userId: string; weightKg: number; goals: any; onApplied: () => void; targetFat?: number | null; targetMuscle?: number | null; onSetTarget?: () => void }) {
  const week = format(startOfWeek(new Date(), { weekStartsOn: 1 }), "yyyy-MM-dd");
  const key = `nutriscan:checkin:${userId}`;
  const [done, setDone] = useState(() => localStorage.getItem(key) === week);
  const [busy, setBusy] = useState(false);
  const { data: r } = useAdaptiveTdee(userId);
  const [latest, setLatest] = useState<{ fat?: number | null; muscle?: number | null }>({});
  const [sportData, setSportData] = useState<{ avgS1: number; avgS2: number; avg14: number } | null>(null);
  const [sportChoice, setSportChoice] = useState<"keep" | "adjust">("keep");

  useEffect(() => {
    supabase.from("body_composition").select("body_fat_percent, muscle_mass_kg").eq("user_id", userId).order("recorded_at", { ascending: false }).limit(20)
      .then(({ data }) => setLatest({ fat: data?.find(d => d.body_fat_percent)?.body_fat_percent, muscle: data?.find(d => d.muscle_mass_kg)?.muscle_mass_kg }));

    supabase.from("profiles").select("sport_allowed_sources").eq("user_id", userId).single().then(({ data }) => {
      const allowed = Array.isArray((data as any)?.sport_allowed_sources) ? (data as any).sport_allowed_sources : [];
      if (allowed.length) {
        loadTwoWeeksSportBreakdown(userId, allowed).then(setSportData);
      }
    });
  }, [userId]);

  if (done || !r || r.status !== "ok" || r.confidence !== "high" || !goals) return null;
  const goalType = goals.goalType ?? "maintain";
  const ts = targetStatus(goalType, { fat: targetFat, muscle: targetMuscle }, latest);
  const reached = ts?.kind === "reached";
  const sportArb = sportData ? detectSportArbitration(sportData.avgS1, sportData.avgS2) : null;
  const effectiveTdee = sportArb?.hasGap && sportChoice === "keep" ? r.tdee + (sportArb.avgS2 - sportData!.avg14) : r.tdee;
  const p = proposeCheckin(goals, effectiveTdee, weightKg, reached ? "maintain" : goalType);
  if (!p && !ts) return null;
  const what = ts?.metric === "fat" ? "masse grasse" : "masse musculaire";
  const close = () => { localStorage.setItem(key, week); setDone(true); };
  const accept = async () => {
    setBusy(true);
    try {
      const { data, error: e1 } = await supabase.from("profiles").select("goals").eq("user_id", userId).single();
      if (e1) throw e1;
      const { error } = await supabase.from("profiles").update({ goals: { ...(data?.goals as any), ...p, ...(reached ? { goalType: "maintain" } : {}) } as any }).eq("user_id", userId);
      if (error) throw error;
      await supabase.from("goals_history").upsert({ user_id: userId, recorded_at: format(new Date(), "yyyy-MM-dd"), ...p, source: "checkin" } as any, { onConflict: "user_id,recorded_at" });
      toast.success("Nouvelles cibles appliquées");
      close(); onApplied();
    } catch (e: any) { toast.error(e.message); } finally { setBusy(false); }
  };
  const d = p ? p.calories - goals.calories : 0;
  const row = (l: string, a: number, b: number, u: string) => (
    <div className="flex justify-between"><span className="text-muted-foreground">{l}</span><span>{Math.round(a)} → <b className={a !== b ? "text-primary" : ""}>{b}</b> {u}</span></div>
  );
  return (
    <section className="bg-card rounded-2xl p-4 shadow-card mb-3 space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2"><ClipboardCheck className="w-4 h-4 text-primary" /><h2 className="font-display font-semibold text-base">Bilan hebdo prêt</h2></div>
        <Button variant="ghost" size="icon" className="h-8 w-8 -mr-2 -mt-2 shrink-0" onClick={close} disabled={busy} aria-label="Fermer le bilan hebdomadaire"><X className="h-4 w-4" /></Button>
      </div>
      {ts?.kind === "missing" && <div className="text-sm rounded-lg bg-muted p-2 space-y-2"><p>⚠️ Phase {LABELS[goalType]} sans cible de {what} : la définir permet de savoir quand stabiliser.</p>{onSetTarget && <Button size="sm" variant="outline" onClick={onSetTarget}>Définir ma cible</Button>}</div>}
      {ts?.kind === "progress" && <p className="text-sm">🎯 Encore {ts.remaining} {ts.metric === "fat" ? "%" : "kg"} de {what} avant l'objectif.</p>}
      {reached && <p className="text-sm font-medium text-primary">🎉 Cible de {what} atteinte ! Proposition : passer en maintien.</p>}
            {sportArb?.hasGap && sportData && (
        <div className="text-xs rounded-xl bg-muted/70 p-3 space-y-2 border border-border/50">
          <p className="font-medium text-foreground">
            🏃 Activité quinzaine : {sportData.avgS1} kcal/j (semaine passée) vs {sportData.avgS2} kcal/j (semaine précédente) ({sportArb.deltaKcal > 0 ? "+" : ""}{sportArb.deltaKcal} kcal/j).
          </p>
          <p className="text-muted-foreground">
            Écart constaté : s'agit-il d'un aléa ponctuel (reprise de votre cadence) ou de votre nouveau rythme habituel ?
          </p>
          <div className="flex flex-col gap-2 pt-1 sm:flex-row">
            <Button size="sm" variant={sportChoice === "keep" ? "default" : "outline"} className="w-full flex-1 text-xs h-auto min-h-9 whitespace-normal leading-tight py-2 sm:w-auto" onClick={() => setSportChoice("keep")}>
              Aléa ponctuel (cadence habituelle)
            </Button>
            <Button size="sm" variant={sportChoice === "adjust" ? "default" : "outline"} className="w-full flex-1 text-xs h-auto min-h-9 whitespace-normal leading-tight py-2 sm:w-auto" onClick={() => setSportChoice("adjust")}>
              Nouveau rythme (ajuster)
            </Button>
          </div>
        </div>
      )}
      {p && <><p className="text-sm text-muted-foreground">
        Métabolisme constaté {r.tdee} kcal/j, tendance {r.slopeKgPerWeek > 0 ? "+" : ""}{r.slopeKgPerWeek} kg/sem. Objectif {LABELS[reached ? "maintain" : goalType] ?? goalType} : ajustement de {d > 0 ? "+" : ""}{d} kcal.
      </p>
      <div className="text-sm space-y-1">
        {row("Calories", goals.calories, p.calories, "kcal")}
        {row("Protéines", goals.proteins, p.proteins, "g")}
        {row("Glucides", goals.carbs, p.carbs, "g")}
        {row("Lipides", goals.fats, p.fats, "g")}
      </div></>}
      <div className="flex gap-2">
        {p && <Button className="flex-1" onClick={accept} disabled={busy}>{reached ? "Passer en maintien" : "Accepter"}</Button>}
        <Button variant="outline" className="flex-1" onClick={close} disabled={busy}>{p ? "Ignorer" : "Compris"}</Button>
      </div>
    </section>
  );
}
