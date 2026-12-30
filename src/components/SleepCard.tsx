import { useState } from "react";
import { format, parseISO } from "date-fns";
import { fr } from "date-fns/locale";
import { Moon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "@/hooks/use-toast";
import { useSleepNights } from "@/hooks/useSleepNights";
import { importSleep } from "@/services/health-connect";
import { formatSleep, sleepLevel, weeklySleep } from "@/utils/sleep";

export default function SleepCard({ userId }: { userId: string }) {
  const { data: nights, isPending, isError, refetch } = useSleepNights(userId);
  const [busy, setBusy] = useState(false);
  const today = format(new Date(), "yyyy-MM-dd");
  const last = nights?.[nights.length - 1];
  const week = nights && weeklySleep(nights, today);
  const level = last && sleepLevel(last.duration_minutes);

  const sync = async () => {
    setBusy(true);
    try {
      const count = await importSleep(userId);
      if (!count) toast({ title: "Aucune nuit trouvée", description: "Vérifiez que votre montre ou application partage le sommeil avec Santé Connect." });
    } catch (error) {
      toast({ title: "Sommeil non importé", description: error instanceof Error ? error.message : "Réessayez.", variant: "destructive" });
    } finally { setBusy(false); }
  };

  return <section aria-label="Sommeil" className="flex animate-fade-up items-center gap-3 rounded-2xl bg-card p-4 shadow-card">
    <Moon className="h-7 w-7 shrink-0 text-nutri-blue" />
    {isPending ? <p role="status" className="text-xs text-muted-foreground">Chargement…</p>
      : isError ? <p role="alert" className="text-xs">Sommeil illisible pour le moment. <Button variant="link" size="sm" onClick={() => void refetch()}>Réessayer</Button></p>
      : !last ? <>
        <p className="min-w-0 flex-1 text-xs text-muted-foreground"><span className="block font-semibold text-foreground">Sommeil</span>Aucune nuit reçue de Santé Connect.</p>
        <Button size="sm" variant="outline" disabled={busy} onClick={() => void sync()}>{busy ? "Import…" : "Importer"}</Button>
      </> : <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3">
          <p className="text-xs font-semibold">{last.date === today ? "Sommeil cette nuit" : `Sommeil · nuit du ${format(parseISO(last.date), "d MMM", { locale: fr })}`}</p>
          <span className={`text-xs font-medium ${level!.low ? "text-destructive" : "text-primary"}`}>{level!.label}</span>
        </div>
        <p className="font-display text-xl font-bold tabular-nums">{formatSleep(last.duration_minutes)}</p>
        <p className="text-xs text-muted-foreground">
          {last.deep_sleep_minutes !== null && last.rem_sleep_minutes !== null && <span className="block">Profond {formatSleep(last.deep_sleep_minutes)} · Paradoxal {formatSleep(last.rem_sleep_minutes)}</span>}
          {week && <span className="block">Moyenne 7 jours : {formatSleep(week.average)} ({week.count} nuit{week.count > 1 ? "s" : ""})</span>}
        </p>
      </div>}
  </section>;
}
