import { useEffect } from "react";
import { Capacitor } from "@capacitor/core";
import { App } from "@capacitor/app";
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
    const visible = () => { if (document.visibilityState === "visible") refresh(); };
    document.addEventListener("visibilitychange", visible);
    window.addEventListener(REMINDERS_CHANGED, refresh);
    window.addEventListener(INTAKE_CHANGED, intake);
    const listener = App.addListener("appStateChange", state => { if (state.isActive) refresh(); });
    return () => {
      document.removeEventListener("visibilitychange", visible);
      window.removeEventListener(REMINDERS_CHANGED, refresh);
      window.removeEventListener(INTAKE_CHANGED, intake);
      void listener.then(handle => handle.remove());
    };
  }, [userId]);
  return null;
}