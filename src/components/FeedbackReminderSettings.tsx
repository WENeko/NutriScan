import { useEffect, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { Bell } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { toast } from "@/hooks/use-toast";
import { FEEDBACK_REMINDER_CHANGED, loadFeedbackReminder, storeFeedbackReminder } from "@/services/feedbackReminders";
import { requestIntakePermission } from "@/services/intakeReminders";

export default function FeedbackReminderSettings({ userId }: { userId: string }) {
  const android = Capacitor.getPlatform() === "android";
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(true);
  useEffect(() => {
    let alive = true;
    loadFeedbackReminder(userId).then((v) => { if (alive) { setEnabled(v); setBusy(false); } }).catch(() => undefined);
    return () => { alive = false; };
  }, [userId]);
  const change = async (next: boolean) => {
    setBusy(true);
    try {
      if (next && !(await requestIntakePermission())) {
        toast({ title: "Notifications non autorisées", description: "Autorisez-les dans les autorisations de l’appareil, puis réessayez.", variant: "destructive" });
        return;
      }
      await storeFeedbackReminder(userId, next);
      setEnabled(next);
      window.dispatchEvent(new Event(FEEDBACK_REMINDER_CHANGED));
    } catch { toast({ title: "Réglage non enregistré", description: "Réessayez.", variant: "destructive" }); }
    finally { setBusy(false); }
  };
  return <section className="animate-fade-up rounded-2xl bg-card p-5 shadow-card">
    <div className="flex items-center justify-between gap-3">
      <h2 id="feedback-reminder" className="flex items-center gap-2 font-display text-base font-semibold"><Bell className="h-4 w-4 text-primary" />Rappel de ressenti</h2>
      <Switch aria-labelledby="feedback-reminder" checked={enabled} disabled={busy || !android} onCheckedChange={(v) => void change(v)} />
    </div>
    <p className="mt-2 text-xs text-muted-foreground">{android ? "Une notification 1 h 30 après chaque repas pour noter énergie, digestion et satiété." : "Ce rappel est disponible dans l’application Android."}</p>
  </section>;
}
