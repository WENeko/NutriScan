import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { loadSleepNights, SLEEP_CHANGED } from "@/services/sleep";

// networkMode "always": this read is local and must run without a connection.
export function useSleepNights(userId: string) {
  const client = useQueryClient();
  useEffect(() => {
    const refresh = () => { void client.invalidateQueries({ queryKey: ["sleep-nights"] }); };
    window.addEventListener(SLEEP_CHANGED, refresh);
    return () => window.removeEventListener(SLEEP_CHANGED, refresh);
  }, [client]);
  return useQuery({ queryKey: ["sleep-nights", userId], queryFn: () => loadSleepNights(userId), networkMode: "always", retry: false });
}
