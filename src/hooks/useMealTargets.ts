import { useCallback, useEffect, useState } from "react";
import { cloudRepository as supabase } from "@/services/local-db/cloud-repository";
import { DEFAULT_MEAL_TARGETS, normalizeMealTargets, validSlots, type MealTargetSettings } from "@/utils/meal-targets";
import { toast } from "@/hooks/use-toast";
const EVENT = "nutriscan:meal-targets";
export function useMealTargets(userId: string) {
  const [settings, setSettings] = useState(DEFAULT_MEAL_TARGETS);
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    let active = true;
    setLoaded(false); setSettings(DEFAULT_MEAL_TARGETS);
    const load = async () => {
      const { data, error } = await supabase.from("profiles").select("meal_targets").eq("user_id", userId).single();
      if (!active) return;
      if (error) { toast({ title: "Répartition indisponible", variant: "destructive" }); return; }
      setSettings(normalizeMealTargets(data?.meal_targets)); setLoaded(true);
    };
    const listener = (event: Event) => { if ((event as CustomEvent<string>).detail === userId) void load(); };
    void load(); window.addEventListener(EVENT, listener);
    return () => { active = false; window.removeEventListener(EVENT, listener); };
  }, [userId]);
  const save = useCallback(async (next: MealTargetSettings) => {
    if (!loaded || saving || !validSlots(next.slots)) return false;
    setSaving(true);
    const { data, error } = await supabase.from("profiles").update({ meal_targets: JSON.parse(JSON.stringify(next)) }).eq("user_id", userId).select("user_id").single();
    setSaving(false);
    if (error || !data) { toast({ title: "Répartition non enregistrée", variant: "destructive" }); return false; }
    setSettings(next); window.dispatchEvent(new CustomEvent(EVENT, { detail: userId }));
    toast({ title: "Répartition enregistrée" }); return true;
  }, [userId, loaded, saving]);
  return { settings, loaded, saving, save };
}