import { useEffect } from "react";
import { Capacitor } from "@capacitor/core";
import { App } from "@capacitor/app";
import { REMINDERS_CHANGED, syncWeighinNotifications } from "@/services/weighinNotifications";

export default function WeighinNotificationSync({ userId }: { userId: string | null }) {
  useEffect(() => {
    if (Capacitor.getPlatform() !== "android") return;
    const refresh = () => { void syncWeighinNotifications(userId).catch(() => console.warn("Rappels de pesée : synchronisation indisponible.")); };
    refresh();
    const visible = () => { if (document.visibilityState === "visible") refresh(); };
    document.addEventListener("visibilitychange", visible);
    window.addEventListener(REMINDERS_CHANGED, refresh);
    const listener = App.addListener("appStateChange", state => { if (state.isActive) refresh(); });
    return () => {
      document.removeEventListener("visibilitychange", visible);
      window.removeEventListener(REMINDERS_CHANGED, refresh);
      void listener.then(handle => handle.remove());
    };
  }, [userId]);
  return null;
}