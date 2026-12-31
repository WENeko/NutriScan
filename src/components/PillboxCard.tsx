import { useState } from "react";
import { format } from "date-fns";
import { Check, Pill, Settings } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { toast } from "@/hooks/use-toast";
import { useDayIntakes } from "@/hooks/useDayIntakes";
import { confirmIntake, dayPart, removeIntake, type DayIntake } from "@/services/intakeActions";
import IntakeRemindersSettings from "./IntakeRemindersSettings";

interface IntakeMeal { id: string; timestamp: string; meal_name?: string | null; source?: string | null }
interface Props { userId: string; meals: IntakeMeal[]; onRefresh: () => void; onRemoved: (mealId: string) => void }

export default function PillboxCard({ userId, meals, onRefresh, onRemoved }: Props) {
  const now = new Date();
  const { data: intakes, isPending, isError, refetch } = useDayIntakes(userId, format(now, "yyyy-MM-dd"));
  const [busy, setBusy] = useState(false);
  const taken = new Map(meals.filter(m => m.source === "intake").map(m => [m.id, m]));
  const planned = new Set(intakes?.map(i => i.mealId));
  // Doses recorded today for another day or a since-deleted reminder stay visible and removable.
  const others = [...taken.values()].filter(m => format(new Date(m.timestamp), "yyyy-MM-dd") === format(now, "yyyy-MM-dd") && !planned.has(m.id));
  const done = intakes?.filter(i => taken.has(i.mealId)).length ?? 0;

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    try { await work(); }
    catch (error) { toast({ title: "Prise non mise à jour", description: error instanceof Error ? error.message : "Réessayez.", variant: "destructive" }); }
    finally { setBusy(false); onRefresh(); }
  };
  const take = (list: DayIntake[]) => run(async () => { for (const intake of list) await confirmIntake(userId, intake); });
  const undo = (meal: IntakeMeal) => run(async () => { await removeIntake(meal.id, meal.timestamp); onRemoved(meal.id); });

  const row = (key: string, name: string, detail: string, meal: IntakeMeal | undefined, onTake?: () => void, late = false) =>
    <li key={key}><button type="button" disabled={busy} aria-pressed={!!meal} aria-label={`${name}, ${detail}`} onClick={() => meal ? void undo(meal) : onTake?.()}
      className="flex min-h-11 w-full items-center gap-3 rounded-xl px-2 py-1.5 text-left transition-colors hover:bg-accent disabled:opacity-60">
      <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 ${meal ? "border-primary bg-primary text-primary-foreground" : "border-muted-foreground/40"}`}>{meal && <Check className="h-3.5 w-3.5" />}</span>
      <span className="min-w-0 flex-1"><span className="block break-words text-sm font-medium">{name}</span><span className="block text-xs text-muted-foreground">{detail}</span></span>
      <span className={`shrink-0 text-xs ${meal ? "text-primary" : late ? "font-semibold text-foreground" : "text-muted-foreground"}`}>{meal ? `Pris à ${format(new Date(meal.timestamp), "HH:mm")}` : late ? "À prendre" : "Prévu"}</span>
    </button></li>;

  return <section aria-label="Compléments du jour" className="animate-fade-up space-y-2 rounded-2xl bg-card p-4 shadow-card">
    <div className="flex items-center gap-2">
      <Pill className="h-4 w-4 shrink-0 text-primary" />
      <h2 className="min-w-0 flex-1 font-display text-base font-semibold">Compléments du jour</h2>
      {!!intakes?.length && <span className="text-xs tabular-nums text-muted-foreground">{done}/{intakes.length}</span>}
      <Sheet>
        <SheetTrigger asChild><Button variant="ghost" size="icon" aria-label="Gérer mes prises"><Settings className="h-4 w-4" /></Button></SheetTrigger>
        <SheetContent side="bottom" className="max-h-[90dvh] overflow-y-auto rounded-t-2xl">
          <SheetHeader className="mb-3"><SheetTitle>Mes prises</SheetTitle><SheetDescription>Compléments, horaires et doses.</SheetDescription></SheetHeader>
          <IntakeRemindersSettings userId={userId} />
        </SheetContent>
      </Sheet>
    </div>
    {isPending ? <p role="status" className="text-xs text-muted-foreground">Chargement…</p>
      : isError ? <p role="alert" className="text-xs">Prises illisibles pour le moment. <Button variant="link" size="sm" onClick={() => void refetch()}>Réessayer</Button></p>
      : !intakes.length && !others.length ? <p className="text-xs text-muted-foreground">Aucune prise prévue aujourd’hui. Ajoutez vos compléments avec la roue dentée.</p>
      : <>
        {(["Matin", "Midi", "Soir"] as const).map(part => {
          const list = intakes.filter(i => dayPart(i.slot.time) === part);
          const left = list.filter(i => !taken.has(i.mealId));
          return !!list.length && <div key={part}>
            <div className="flex min-h-8 items-center justify-between"><h3 className="text-xs font-semibold text-muted-foreground">{part}</h3>
              {left.length > 1 && <Button size="sm" variant="ghost" className="h-8 text-xs text-primary" disabled={busy} aria-label={`Tout valider, ${part.toLowerCase()}`} onClick={() => void take(left)}>Tout valider</Button>}</div>
            <ul>{list.map(i => row(i.mealId, i.reminder.name, `${i.slot.time} · ${i.slot.quantity} ${i.slot.unit}${i.reminder.note.trim() ? ` · ${i.reminder.note.trim()}` : ""}`, taken.get(i.mealId), () => void take([i]), i.slot.time <= format(now, "HH:mm")))}</ul>
          </div>;
        })}
        {!!others.length && <div><h3 className="text-xs font-semibold text-muted-foreground">Autres prises</h3><ul>{others.map(m => row(m.id, m.meal_name || "Prise", "Hors planning du jour", m))}</ul></div>}
      </>}
  </section>;
}
