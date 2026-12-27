import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { FEEDBACK_CHANGED, loadFeedbackItems, loadMealFeedback } from "@/services/mealFeedback";
import { analyzeFeedback } from "@/utils/biofeedback";

const ROOT = "meal-feedback";

function useFeedbackInvalidation() {
  const client = useQueryClient();
  useEffect(() => {
    const refresh = () => { void client.invalidateQueries({ queryKey: [ROOT] }); };
    window.addEventListener(FEEDBACK_CHANGED, refresh);
    return () => window.removeEventListener(FEEDBACK_CHANGED, refresh);
  }, [client]);
}

// networkMode "always": these reads are local and must run without a connection.
export function useMealFeedback(userId: string) {
  useFeedbackInvalidation();
  return useQuery({ queryKey: [ROOT, "rows", userId], queryFn: () => loadMealFeedback(userId), networkMode: "always", retry: false });
}

export function useBiofeedbackAnalysis(userId: string, enabled = true) {
  useFeedbackInvalidation();
  return useQuery({
    queryKey: [ROOT, "analysis", userId], enabled, networkMode: "always", retry: false,
    queryFn: async () => {
      const feedback = await loadMealFeedback(userId);
      return analyzeFeedback(feedback, await loadFeedbackItems(userId, feedback));
    },
  });
}
