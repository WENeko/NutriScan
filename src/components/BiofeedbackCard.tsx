import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useBiofeedbackAnalysis } from "@/hooks/useBiofeedback";
import { FEEDBACK_TAGS, MIN_OCCURRENCES, type FoodInsight, type InsightKind } from "@/utils/biofeedback";

const pct = (v: number) => `${Math.round(v * 100)} %`;
const score = (v: number) => `${v.toFixed(1).replace(".", ",")}/5`;
const SECTIONS: { title: string; kinds: InsightKind[] }[] = [
  { title: "Digestion à surveiller", kinds: ["sensitive"] },
  { title: "Énergie", kinds: ["low_energy", "high_energy"] },
  { title: "Satiété", kinds: ["low_satiety", "high_satiety"] },
  { title: "Soif", kinds: ["thirst"] },
  { title: "Bien tolérés", kinds: ["tolerated"] },
];
const PREVIEW = 5;

function detail(i: FoodInsight) {
  const count = Math.round(i.value * i.occurrences);
  if (i.kind === "tolerated") return count ? `${count} inconfort sur ${i.occurrences} repas` : `Aucun inconfort sur ${i.occurrences} repas`;
  if (i.kind === "sensitive") {
    const tag = FEEDBACK_TAGS.find((t) => t.value === i.topTag)?.label.toLowerCase();
    return `${count} inconforts sur ${i.occurrences} repas${tag ? `, surtout ${tag}` : ""} · ${pct(i.others!)} sans cet aliment`;
  }
  if (i.kind === "thirst") return `${count} fois sur ${i.occurrences} repas · ${pct(i.others!)} sans cet aliment`;
  return `${score(i.value)} sur ${i.occurrences} repas · ${score(i.others!)} sans cet aliment`;
}

function Section({ title, items }: { title: string; items: FoodInsight[] }) {
  const [all, setAll] = useState(false);
  return <div>
    <h4 className="mb-1 text-xs font-semibold text-muted-foreground">{title}</h4>
    <ul className="divide-y divide-border">
      {(all ? items : items.slice(0, PREVIEW)).map((i) => <li key={i.kind + i.key} className="py-2">
        <p className="break-words text-sm font-medium">{i.name}</p>
        <p className={`text-xs ${i.kind === "sensitive" || i.kind.startsWith("low_") ? "text-destructive" : "text-muted-foreground"}`}>{detail(i)}</p>
      </li>)}
    </ul>
    {items.length > PREVIEW && <Button variant="ghost" size="sm" onClick={() => setAll(!all)}>{all ? "Réduire" : `Voir les ${items.length}`}</Button>}
  </div>;
}

export default function BiofeedbackCard({ userId }: { userId: string }) {
  const { data, isPending, isError, refetch } = useBiofeedbackAnalysis(userId);
  const sections = SECTIONS.map((s) => ({ ...s, items: data?.insights.filter((i) => s.kinds.includes(i.kind)) ?? [] })).filter((s) => s.items.length);
  return <section className="animate-fade-up space-y-3 rounded-2xl bg-card p-4 shadow-card" aria-label="Ressenti après repas">
    <div className="flex items-baseline justify-between gap-2">
      <h3 className="font-display text-sm font-semibold">Ressenti après repas</h3>
      {data && <span className="text-xs text-muted-foreground">{data.mealCount} repas noté{data.mealCount > 1 ? "s" : ""}</span>}
    </div>
    {isPending ? <p role="status" className="text-xs text-muted-foreground">Chargement…</p>
      : isError ? <div role="alert" className="text-xs">Ressentis illisibles pour le moment. <Button variant="link" size="sm" onClick={() => void refetch()}>Réessayer</Button></div>
      : sections.length ? <>
        {sections.map((s) => <Section key={s.title} title={s.title} items={s.items} />)}
        <p className="text-[11px] text-muted-foreground">Associations observées dans vos repas : ni preuve de cause, ni avis médical.{data!.setAside ? ` ${data!.setAside} repas avec séance, mauvais sommeil ou caféine écarté${data!.setAside > 1 ? "s" : ""} des comparaisons concernées.` : ""}</p>
      </> : <p className="text-xs text-muted-foreground">Notez votre ressenti depuis la carte d’un repas. Les premiers résultats apparaissent quand un aliment revient dans au moins {MIN_OCCURRENCES} repas comparables.</p>}
  </section>;
}
