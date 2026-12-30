import { useCallback, useEffect, useState } from "react";
import { Leaf, Utensils, Zap, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Drawer, DrawerContent, DrawerDescription, DrawerFooter, DrawerHeader, DrawerTitle } from "@/components/ui/drawer";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { toast } from "@/hooks/use-toast";
import { format } from "date-fns";
import { useSleepNights } from "@/hooks/useSleepNights";
import { formatSleep, isShortNight, type SleepNight } from "@/utils/sleep";
import { useMealFeedback } from "@/hooks/useBiofeedback";
import { useBackHandler } from "@/lib/backNavigation";
import { clearMealFeedbackRequest, deleteMealFeedback, FEEDBACK_REQUESTED, pendingMealFeedback, requestMealFeedback, saveMealFeedback } from "@/services/mealFeedback";
import { FEEDBACK_TAGS, hasFeedbackContent, type FeedbackTag, type FoodInsight, type Gauge, type MealFeedback } from "@/utils/biofeedback";

const GAUGES: { key: Gauge; label: string; low: string; high: string; icon: LucideIcon }[] = [
  { key: "energy", label: "Énergie", low: "Épuisé", high: "En forme", icon: Zap },
  { key: "digestive_comfort", label: "Confort digestif", low: "Inconfort", high: "Léger", icon: Leaf },
  { key: "satiety", label: "Satiété", low: "Encore faim", high: "Rassasié", icon: Utensils },
];
const CONTEXTS = [
  { key: "workout_close", label: "Séance proche" },
  { key: "poor_sleep", label: "Mauvais sommeil" },
  { key: "caffeine", label: "Caféine" },
] as const;
const chip = "h-auto min-h-10 rounded-full border border-border px-3 py-2 text-xs data-[state=on]:border-primary data-[state=on]:bg-primary data-[state=on]:text-primary-foreground";

export interface FeedbackMeal { id: string; timestamp: string; meal_name?: string | null; peri_workout?: string }

function FeedbackForm({ userId, meal, existing, night, onClose }: { userId: string; meal: FeedbackMeal; existing?: MealFeedback; night?: SleepNight; onClose: () => void }) {
  const [draft, setDraft] = useState<MealFeedback>(() => existing ?? {
    meal_id: meal.id, energy: null, digestive_comfort: null, satiety: null, tags: [],
    workout_close: !!meal.peri_workout && meal.peri_workout !== "none", poor_sleep: isShortNight(night), caffeine: false, recorded_at: "",
  });
  const [busy, setBusy] = useState(false);
  const minutes = (Date.now() - new Date(meal.timestamp).getTime()) / 60_000;

  const run = async (action: () => Promise<void>, done: string) => {
    setBusy(true);
    try { await action(); toast({ title: done }); onClose(); }
    catch (error) {
      toast({ title: "Ressenti non enregistré", description: error instanceof Error ? error.message : "Réessayez.", variant: "destructive" });
      setBusy(false);
    }
  };

  return <>
    <DrawerHeader className="pb-2 text-left">
      <DrawerTitle className="font-display">Comment vous sentez-vous ?</DrawerTitle>
      <DrawerDescription className="text-xs">
        {meal.meal_name || "Votre repas"}{!existing && minutes < 45 ? " · Plus fiable 1 à 2 h après le repas." : ""}
      </DrawerDescription>
    </DrawerHeader>
    <div className="space-y-5 overflow-y-auto px-4 pb-2">
      {GAUGES.map(({ key, label, low, high, icon: Icon }) => <div key={key}>
        <p className="mb-1.5 flex items-center gap-1.5 text-sm font-semibold"><Icon className="h-4 w-4 text-primary" />{label}</p>
        <ToggleGroup type="single" aria-label={label} value={draft[key] === null ? "" : String(draft[key])}
          onValueChange={(v) => setDraft({ ...draft, [key]: v ? Number(v) : null })} className="grid grid-cols-5 gap-1.5">
          {[1, 2, 3, 4, 5].map((n) => <ToggleGroupItem key={n} value={String(n)} aria-label={`${label} ${n} sur 5`}
            className="h-11 rounded-xl bg-muted text-base font-semibold tabular-nums data-[state=on]:bg-primary data-[state=on]:text-primary-foreground">{n}</ToggleGroupItem>)}
        </ToggleGroup>
        <div className="mt-1 flex justify-between text-[11px] text-muted-foreground"><span>{low}</span><span>{high}</span></div>
      </div>)}
      <div>
        <p className="mb-1.5 text-sm font-semibold">Symptômes <span className="font-normal text-muted-foreground">· facultatif</span></p>
        <ToggleGroup type="multiple" aria-label="Symptômes" value={draft.tags} onValueChange={(v) => setDraft({ ...draft, tags: v as FeedbackTag[] })} className="flex-wrap justify-start gap-1.5">
          {FEEDBACK_TAGS.map((t) => <ToggleGroupItem key={t.value} value={t.value} className={chip}>{t.label}</ToggleGroupItem>)}
        </ToggleGroup>
      </div>
      <div>
        <p className="mb-1.5 text-sm font-semibold">Contexte <span className="font-normal text-muted-foreground">· évite les fausses associations</span></p>
        <ToggleGroup type="multiple" aria-label="Contexte" value={CONTEXTS.filter((c) => draft[c.key]).map((c) => c.key)}
          onValueChange={(v) => setDraft({ ...draft, workout_close: v.includes("workout_close"), poor_sleep: v.includes("poor_sleep"), caffeine: v.includes("caffeine") })} className="flex-wrap justify-start gap-1.5">
          {CONTEXTS.map((c) => <ToggleGroupItem key={c.key} value={c.key} className={chip}>{c.label}</ToggleGroupItem>)}
        </ToggleGroup>
        {night && <p className="mt-1.5 text-[11px] text-muted-foreground">Nuit précédente : {formatSleep(night.duration_minutes)}{!existing && isShortNight(night) ? " · « Mauvais sommeil » présélectionné" : ""}</p>}
      </div>
    </div>
    <DrawerFooter className="flex-row pb-[calc(1rem+env(safe-area-inset-bottom))]">
      {existing && <Button variant="outline" className="h-11 rounded-xl" disabled={busy} onClick={() => void run(() => deleteMealFeedback(userId, meal.id), "Ressenti effacé")}>Effacer</Button>}
      <Button className="h-11 flex-1 rounded-xl" disabled={busy || !hasFeedbackContent(draft)}
        onClick={() => void run(() => saveMealFeedback(userId, { ...draft, recorded_at: new Date().toISOString() }), "Ressenti enregistré")}>Enregistrer</Button>
    </DrawerFooter>
  </>;
}

/** One sheet for every meal list; also opened by the optional notification. */
export default function MealFeedbackSheet({ userId, meals }: { userId: string; meals: FeedbackMeal[] }) {
  const { data: feedback, isError, isPending } = useMealFeedback(userId);
  const { data: nights } = useSleepNights(userId);
  const [mealId, setMealId] = useState<string | null>(null);
  useEffect(() => {
    const consume = () => {
      const id = pendingMealFeedback();
      if (!id || isPending || !meals.some((m) => m.id === id)) return;
      clearMealFeedbackRequest();
      // Opening an empty form over an unreadable entry would overwrite it.
      if (isError) toast({ title: "Ressentis indisponibles", description: "Relancez l’application puis réessayez.", variant: "destructive" });
      else setMealId(id);
    };
    consume();
    window.addEventListener(FEEDBACK_REQUESTED, consume);
    return () => window.removeEventListener(FEEDBACK_REQUESTED, consume);
  }, [meals, isPending, isError]);

  const meal = meals.find((m) => m.id === mealId);
  const close = useCallback(() => setMealId(null), []);
  useBackHandler(useCallback(() => { setMealId(null); return true; }, []), !!meal);
  return <Drawer open={!!meal} onOpenChange={(open) => { if (!open) close(); }} shouldScaleBackground={false}>
    <DrawerContent className="mx-auto max-h-[92dvh] max-w-lg">
      {meal && <FeedbackForm key={meal.id} userId={userId} meal={meal} existing={feedback?.find((f) => f.meal_id === meal.id)}
        night={nights?.find((n) => n.date === format(new Date(meal.timestamp), "yyyy-MM-dd"))} onClose={close} />}
    </DrawerContent>
  </Drawer>;
}

export function MealFeedbackPill({ mealId, feedback }: { mealId: string; feedback?: MealFeedback }) {
  const open = (e: React.MouseEvent) => { e.stopPropagation(); requestMealFeedback(mealId); };
  const rated = feedback ? GAUGES.filter((g) => feedback[g.key] !== null) : [];
  const label = feedback
    ? `Modifier le ressenti : ${[...rated.map((g) => `${g.label.toLowerCase()} ${feedback[g.key]} sur 5`), ...feedback.tags.map((t) => FEEDBACK_TAGS.find((k) => k.value === t)!.label)].join(", ")}`
    : "Noter le ressenti";
  return <button type="button" onClick={open} onKeyDown={(e) => e.stopPropagation()} aria-label={label}
    className={`inline-flex min-h-8 items-center gap-2 rounded-full px-3 text-xs font-medium transition-colors ${feedback ? "bg-accent text-accent-foreground" : "border border-dashed border-border text-muted-foreground hover:text-foreground"}`}>
    {!feedback && "Noter le ressenti"}
    {feedback && rated.map(({ key, icon: Icon }) => <span key={key} className={`inline-flex items-center gap-0.5 tabular-nums ${feedback[key]! <= 2 ? "text-destructive" : ""}`}><Icon className="h-3.5 w-3.5" />{feedback[key]}</span>)}
    {feedback && feedback.tags.length > 0 && <span>{feedback.tags.length} symptôme{feedback.tags.length > 1 ? "s" : ""}</span>}
  </button>;
}

export function FoodToleranceBadge({ insight }: { insight?: FoodInsight }) {
  if (!insight) return null;
  const bad = insight.kind === "sensitive";
  return <span title={`${Math.round(insight.value * insight.occurrences)} inconfort(s) sur ${insight.occurrences} repas`}
    className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${bad ? "bg-destructive/10 text-destructive" : "bg-accent text-accent-foreground"}`}>{bad ? "À surveiller" : "Bien toléré"}</span>;
}
