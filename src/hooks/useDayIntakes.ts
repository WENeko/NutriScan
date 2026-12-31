import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { INTAKE_CHANGED } from "@/services/intakeReminders";
import { loadDayIntakes } from "@/services/intakeActions";

// networkMode "always": this read is local and must run without a connection.
export function useDayIntakes(userId: string, day: string) {
  const client = useQueryClient();
  useEffect(() => {
    const refresh = () => { void client.invalidateQueries({ queryKey: ["day-intakes"] }); };
    window.addEventListener(INTAKE_CHANGED, refresh);
    return () => window.removeEventListener(INTAKE_CHANGED, refresh);
  }, [client]);
  return useQuery({ queryKey: ["day-intakes", userId, day], queryFn: () => loadDayIntakes(userId, day), networkMode: "always", retry: false });
}
