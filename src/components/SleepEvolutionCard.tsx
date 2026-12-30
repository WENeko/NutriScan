import type { ReactNode } from "react";
import { format } from "date-fns";
import { Bar, CartesianGrid, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, YAxis } from "recharts";
import { useSleepNights } from "@/hooks/useSleepNights";
import { compareIntake, formatSleep, MIN_COMPARED_DAYS, RECOMMENDED_MINUTES } from "@/utils/sleep";

interface Day { key: string; time: number; date: string; calories?: number | null; weight?: number | null }
interface Props {
  userId: string; days: Day[]; visibleDays: Day[]; timeAxis: ReactNode;
  margin: { top: number; right: number; bottom: number; left: number };
  frame: (chart: ReactNode) => ReactNode;
}

/** Hidden until a night exists, so people who don't track sleep see no empty chart. */
export default function SleepEvolutionCard({ userId, days, visibleDays, timeAxis, margin, frame }: Props) {
  const { data: nights } = useSleepNights(userId);
  if (!nights?.length) return null;
  const byDate = new Map(nights.map((n) => [n.date, n.duration_minutes]));
  const data = visibleDays.map((d) => ({ ...d, sleep: byDate.has(d.key) ? byDate.get(d.key)! / 60 : null }));
  const intake = compareIntake(nights, days, format(new Date(), "yyyy-MM-dd"));
  const gap = intake.short !== null && intake.rested !== null ? intake.short - intake.rested : null;
  return <section aria-label="Sommeil" className="animate-fade-up space-y-3 rounded-2xl bg-card p-4 shadow-card">
    <h3 className="font-display text-sm font-semibold">Sommeil et poids</h3>
    {frame(<ResponsiveContainer width="100%" height="100%">
      <ComposedChart data={data} margin={margin}>
        <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--muted))" vertical={false} />
        {timeAxis}
        <YAxis yAxisId="sleep" width={60} unit=" h" domain={[0, (max: number) => Math.max(9, Math.ceil(max))]} allowDecimals={false} tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }} axisLine={false} tickLine={false} />
        <YAxis yAxisId="weight" hide domain={["dataMin - 1", "dataMax + 1"]} />
        <Tooltip filterNull={false} cursor={{ fill: "hsl(var(--muted))" }} content={({ active, label }) => {
          const item = active && data.find((d) => d.time === Number(label));
          return item ? <div className="rounded-lg border border-border bg-popover p-2.5 text-xs text-popover-foreground shadow-xl">
            <p className="text-muted-foreground">{item.date}</p>
            <p className="font-bold">{item.sleep === null ? "Aucune nuit" : formatSleep(item.sleep * 60)}</p>
            {item.weight != null && <p>{item.weight} kg</p>}
          </div> : null;
        }} />
        <ReferenceLine yAxisId="sleep" y={RECOMMENDED_MINUTES / 60} stroke="hsl(var(--muted-foreground))" strokeDasharray="4 4" />
        <Bar yAxisId="sleep" dataKey="sleep" fill="hsl(var(--nutri-blue) / 0.5)" radius={[4, 4, 0, 0]} maxBarSize={28} isAnimationActive={false} />
        <Line yAxisId="weight" type="monotone" dataKey="weight" stroke="hsl(var(--primary))" strokeWidth={2} dot={{ r: 2 }} connectNulls isAnimationActive={false} />
      </ComposedChart>
    </ResponsiveContainer>)}
    <div className="flex flex-wrap justify-center gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
      <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-nutri-blue/50" />Sommeil</span>
      <span className="flex items-center gap-1.5"><span className="h-0.5 w-4 bg-primary" />Poids</span>
      <span className="flex items-center gap-1.5"><span className="w-4 border-t-2 border-dashed border-muted-foreground" />Repère 7 h</span>
    </div>
    {gap !== null ? <div className="space-y-1 text-xs">
      <p className="font-semibold">{Math.abs(gap) < 50 ? "Apports similaires après une nuit de moins de 7 h" : `${Math.abs(gap)} kcal de ${gap > 0 ? "plus" : "moins"} en moyenne après une nuit de moins de 7 h`}</p>
      <p className="text-muted-foreground">{intake.short} kcal sur {intake.shortDays} jours, contre {intake.rested} kcal sur {intake.restedDays} jours après 7 h ou plus. Association observée, pas une preuve de cause.</p>
    </div> : <p className="text-xs text-muted-foreground">La comparaison avec vos calories demande au moins {MIN_COMPARED_DAYS} jours avec repas après des nuits de moins de 7 h ({intake.shortDays}) et autant après 7 h ou plus ({intake.restedDays}) sur la période choisie.</p>}
  </section>;
}
