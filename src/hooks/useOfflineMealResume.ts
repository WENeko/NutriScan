import { useEffect, useRef, useState } from "react";
import type { QueuedMeal } from "@/lib/offlineMealQueue";

/** One attempt per draft and connection; results still require explicit validation. */
export function useOfflineMealResume({ userId, meals, online, busy, resume }: {
  userId: string;
  meals: QueuedMeal[];
  online: boolean;
  busy: boolean;
  resume: (meal: QueuedMeal) => Promise<void>;
}) {
  const attempts = useRef(new Set<string>());
  const running = useRef(false);
  const latest = useRef({ userId, meals, online, busy, resume });
  latest.current = { userId, meals, online, busy, resume };
  const [visible, setVisible] = useState(document.visibilityState !== "hidden");
  useEffect(() => {
    const change = () => setVisible(document.visibilityState !== "hidden");
    document.addEventListener("visibilitychange", change);
    return () => document.removeEventListener("visibilitychange", change);
  }, []);
  useEffect(() => { attempts.current.clear(); }, [userId, online]);
  useEffect(() => {
    if (!online || busy || !visible || running.current) return;
    const meal = meals.find(row => row.userId === userId && !attempts.current.has(row.id));
    if (!meal) return;
    const timer = window.setTimeout(() => {
      const state = latest.current;
      if (state.busy || !state.online || !navigator.onLine || state.userId !== userId ||
          document.visibilityState === "hidden" || running.current ||
          !state.meals.some(row => row.id === meal.id && row.userId === userId)) return;
      attempts.current.add(meal.id);
      running.current = true;
      void state.resume(meal).catch(() => {}).finally(() => { running.current = false; });
    }, 600);
    return () => window.clearTimeout(timer);
  }, [userId, meals, online, busy, visible]);
}