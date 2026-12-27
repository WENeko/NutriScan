import { useEffect } from "react";
import { Capacitor } from "@capacitor/core";
import { App } from "@capacitor/app";
import { LocalNotifications } from "@capacitor/local-notifications";
import { requestMealFeedback } from "@/services/mealFeedback";
import { syncFeedbackReminders } from "@/services/feedbackReminders";
import { handleIntakeAction } from "@/services/intakeActions";
import { toast } from "@/hooks/use-toast";
import { ToastAction } from "@/components/ui/toast";
import { REMINDERS_CHANGED, syncWeighinNotifications } from "@/services/weighinNotifications";
import { INTAKE_CHANGED, syncIntakeNotifications } from "@/services/intakeReminders";

export default function WeighinNotificationSync({ userId }: { userId: string | null }) {
  useEffect(() => {
    if (Capacitor.getPlatform() !== "android") return;
    const intake = () => { void syncIntakeNotifications(userId).catch(() => console.warn("Rappels de prises : synchronisation indisponible.")); };
    const refresh = () => {
      void syncWeighinNotifications(userId).catch(() => console.warn("Rappels de pesée : synchronisation indisponible."));
      intake();
    };
    refresh();
    if (!userId) void syncFeedbackReminders(null, []).catch(() => console.warn("Rappel de ressenti : annulation indisponible."));
    const visible = () => { if (document.visibilityState === "visible") refresh(); };
    document.addEventListener("visibilitychange", visible);
    window.addEventListener(REMINDERS_CHANGED, refresh);
    window.addEventListener(INTAKE_CHANGED, intake);
    const listener = App.addListener("appStateChange", state => { if (state.isActive) refresh(); });
    const processAction = (action: Parameters<typeof handleIntakeAction>[1]) => {
      if (!userId) return;
      const extra = action.notification.extra;
      if (extra?.kind === "meal_feedback") {
        if (extra.userId === userId) requestMealFeedback(String(extra.mealId));
        return;
      }
      void handleIntakeAction(userId, action).then(result => {
        if (result !== "ignored") toast({ title: result === "confirmed" ? "Prise enregistrée dans le journal" : "Rappel reporté de 15 min" });
      }).catch(error => toast({ title: "Action non effectuée", description: error instanceof Error ? error.message : "Réessayez.", variant: "destructive",
        action: <ToastAction altText="Réessayer la prise" onClick={() => processAction(action)}>Réessayer</ToastAction> }));
    };
    const actions = userId ? LocalNotifications.addListener("localNotificationActionPerformed", processAction) : undefined;
    return () => {
      document.removeEventListener("visibilitychange", visible);
      window.removeEventListener(REMINDERS_CHANGED, refresh);
      window.removeEventListener(INTAKE_CHANGED, intake);
      void listener.then(handle => handle.remove());
      void actions?.then(handle => handle.remove());
    };
  }, [userId]);
  return null;
}