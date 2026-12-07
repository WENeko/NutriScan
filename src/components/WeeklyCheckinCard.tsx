import { useState } from "react";
import { format, startOfWeek } from "date-fns";
import { ClipboardCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { useAdaptiveTdee } from "@/components/AdaptiveTdeeCard";
import { proposeCheckin } from "@/utils/weekly-checkin";

const LABELS: Record<string, string> = { cut: "perte de gras", maintain: "maintien", bulk: "prise de muscle" };

export default function WeeklyCheckinCard({ userId, weightKg, goals, onApplied }: { userId: string; weightKg: number; goals: any; onApplied: () => void }) {
  const week = format(startOfWeek(new Date(), { weekStartsOn: 1 }), "yyyy-MM-dd");
  const key = `nutriscan:checkin:${userId}`;
  const [done, setDone] = useState(() => localStorage.getItem(key) === week);
  const [busy, setBusy] = useState(false);
  const { data: r } = useAdaptiveTdee(userId);
  if (done || !r || r.status !== "ok" || r.confidence !== "high" || !goals) return null;
  const goalType = goals.goalType ?? "maintain";
  const p = proposeCheckin(goals, r.tdee, weightKg, goalType);
  if (!p) return null;
  const close = () => { localStorage.setItem(key, week); setDone(true); };
  const accept = async () => {
    setBusy(true);
    try {
      const { data, error: e1 } = await supabase.from("profiles").select("goals").eq("user_id", userId).single();
      if (e1) throw e1;
      const { error } = await supabase.from("profiles").update({ goals: { ...(data?.goals as any), ...p } as any }).eq("user_id", userId);
      if (error) throw error;
      await supabase.from("goals_history").upsert({ user_id: userId, recorded_at: format(new Date(), "yyyy-MM-dd"), ...p, source: "checkin" } as any, { onConflict: "user_id,recorded_at" });
      toast.success("Nouvelles cibles appliquées");
      close(); onApplied();
    } catch (e: any) { toast.error(e.message); } finally { setBusy(false); }
  };
  const d = p.calories - goals.calories;
  const row = (l: string, a: number, b: number, u: string) => (
    <div className="flex justify-between"><span className="text-muted-foreground">{l}</span><span>{Math.round(a)} → <b className={a !== b ? "text-primary" : ""}>{b}</b> {u}</span></div>
  );
  return (
    <section className="bg-card rounded-2xl p-4 shadow-card mb-3 space-y-3">
      <div className="flex items-center gap-2"><ClipboardCheck className="w-4 h-4 text-primary" /><h2 className="font-display font-semibold text-base">Bilan hebdo prêt</h2></div>
      <p className="text-sm text-muted-foreground">
        Métabolisme constaté {r.tdee} kcal/j, tendance {r.slopeKgPerWeek > 0 ? "+" : ""}{r.slopeKgPerWeek} kg/sem. Objectif {LABELS[goalType] ?? goalType} : ajustement de {d > 0 ? "+" : ""}{d} kcal.
      </p>
      <div className="text-sm space-y-1">
        {row("Calories", goals.calories, p.calories, "kcal")}
        {row("Protéines", goals.proteins, p.proteins, "g")}
        {row("Glucides", goals.carbs, p.carbs, "g")}
        {row("Lipides", goals.fats, p.fats, "g")}
      </div>
      <div className="flex gap-2">
        <Button className="flex-1" onClick={accept} disabled={busy}>Accepter</Button>
        <Button variant="outline" className="flex-1" onClick={close} disabled={busy}>Ignorer</Button>
      </div>
    </section>
  );
}
