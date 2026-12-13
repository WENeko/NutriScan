import { useQuery } from "@tanstack/react-query";
import { TrendingUp } from "lucide-react";
import { cloudRepository as supabase } from "@/services/local-db/cloud-repository";
import { computeAdaptiveTdee, WINDOW_DAYS } from "@/utils/adaptive-tdee";

const localDate = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export function useAdaptiveTdee(userId: string) {
  return useQuery({
    queryKey: ["adaptive-tdee", userId],
    enabled: !!userId,
    queryFn: async () => {
      const now = new Date();
      const from = new Date(now.getTime() - WINDOW_DAYS * 86400000);
      const fromStr = localDate(from);
      const [b, m] = await Promise.all([
        supabase.from("body_composition").select("recorded_at, weight_kg").eq("user_id", userId).gte("recorded_at", fromStr).not("weight_kg", "is", null),
        supabase.from("meals").select("timestamp, total_calories").eq("user_id", userId).gte("timestamp", fromStr).limit(5000),
      ]);
      return computeAdaptiveTdee(
        (b.data ?? []).map((x: any) => ({ date: String(x.recorded_at).slice(0, 10), weightKg: Number(x.weight_kg) })),
        (m.data ?? []).map((x: any) => ({ date: String(x.timestamp).slice(0, 10), kcal: Number(x.total_calories) })),
        localDate(now),
      );
    },
  });
}

export default function AdaptiveTdeeCard({ userId, theoreticalTdee }: { userId: string; theoreticalTdee: number }) {
  const { data: r } = useAdaptiveTdee(userId);
  if (!r) return null;
  const gap = r.status === "ok" ? r.tdee - theoreticalTdee : 0;
  return (
    <section className="bg-card rounded-2xl p-5 shadow-card">
      <div className="flex items-center gap-2 mb-3">
        <TrendingUp className="w-4 h-4 text-primary" />
        <h2 className="font-display font-semibold text-base">Métabolisme constaté</h2>
      </div>
      {r.status === "insufficient" ? (
        <p className="text-sm text-muted-foreground">
          {r.weighIns} pesée(s) sur {r.spanDays} jours. Encore nécessaire : {r.missing.join(", ")}. Le calcul s'adapte à votre rythme de pesée.
        </p>
      ) : (
        <div className="space-y-2 text-sm">
          <div className="grid grid-cols-2 gap-3">
            <div className="bg-accent rounded-xl p-3">
              <div className="text-xs text-muted-foreground">Théorique</div>
              <div className="font-bold text-lg">{theoreticalTdee} <span className="text-xs font-normal text-muted-foreground">kcal</span></div>
            </div>
            <div className="bg-accent rounded-xl p-3">
              <div className="text-xs text-muted-foreground">Constaté</div>
              <div className="font-bold text-lg text-primary">{r.tdee} <span className="text-xs font-normal text-muted-foreground">kcal</span></div>
            </div>
          </div>
          <p className="text-xs text-muted-foreground">
            {r.avgIntake} kcal/j en moyenne, tendance {r.slopeKgPerWeek > 0 ? "+" : ""}{r.slopeKgPerWeek} kg/sem. sur {r.weighIns} pesées ({r.spanDays} j).
            {" "}Écart : {gap > 0 ? "+" : ""}{gap} kcal/j.
            {r.confidence === "consolidating" ? " Tendance encore irrégulière : estimation indicative." : ""}
          </p>
        </div>
      )}
    </section>
  );
}
