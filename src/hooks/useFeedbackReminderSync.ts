import { useEffect } from "react";
import { FEEDBACK_CHANGED } from "@/services/mealFeedback";
import { FEEDBACK_REMINDER_CHANGED, syncFeedbackReminders, type ReminderMeal } from "@/services/feedbackReminders";

export function useFeedbackReminderSync(userId: string, meals: ReminderMeal[]) {
  useEffect(() => {
    const sync = () => { void syncFeedbackReminders(userId, meals).catch(() => console.warn("Rappel de ressenti : synchronisation indisponible.")); };
    sync();
    window.addEventListener(FEEDBACK_CHANGED, sync);
    window.addEventListener(FEEDBACK_REMINDER_CHANGED, sync);
    return () => {
      window.removeEventListener(FEEDBACK_CHANGED, sync);
      window.removeEventListener(FEEDBACK_REMINDER_CHANGED, sync);
    };
  }, [userId, meals]);
}
