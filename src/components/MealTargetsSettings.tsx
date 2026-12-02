import { useEffect, useState } from "react";
import { useMealTargets } from "@/hooks/useMealTargets";
import { MEAL_PRESETS, validSlots } from "@/utils/meal-targets";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Save } from "lucide-react";

export default function MealTargetsSettings({ userId }: { userId: string }) {
  const { settings, loaded, saving, save } = useMealTargets(userId);
  const [draft, setDraft] = useState(settings);
  useEffect(() => { setDraft(settings); }, [settings]);
  const total = draft.slots.reduce((sum, s) => sum + s.percent, 0);
  const disabled = !loaded || saving;
  return <div className="space-y-4 py-3">
    <div className="flex items-center justify-between gap-3"><Label htmlFor="meal-target-enabled">Répartition par repas</Label><Switch id="meal-target-enabled" checked={draft.enabled} disabled={disabled} onCheckedChange={enabled => setDraft(d => ({ ...d, enabled }))} /></div>
    <div className="flex items-center justify-between gap-3"><Label htmlFor="meal-target-macros">Afficher les macros</Label><Switch id="meal-target-macros" checked={draft.showMacros} disabled={disabled} onCheckedChange={showMacros => setDraft(d => ({ ...d, showMacros }))} /></div>
    <div className="flex items-center justify-between gap-3"><Label htmlFor="meal-target-carry">Reporter les calories non consommées</Label><Switch id="meal-target-carry" checked={draft.carryCalories} disabled={disabled} onCheckedChange={carryCalories => setDraft(d => ({ ...d, carryCalories }))} /></div>
    <Select disabled={disabled} onValueChange={key => { const slots = MEAL_PRESETS[key]; if (slots) setDraft(d => ({ ...d, slots: slots.map(s => ({ ...s })) })); }}><SelectTrigger aria-label="Modèle de répartition"><SelectValue placeholder="Choisir un modèle" /></SelectTrigger><SelectContent><SelectItem value="three">3 repas · 25 / 40 / 35 %</SelectItem><SelectItem value="four">4 repas · 25 / 35 / 10 / 30 %</SelectItem><SelectItem value="two">2 repas · 50 / 50 %</SelectItem></SelectContent></Select>
    <div className="grid grid-cols-[minmax(0,1fr)_52px_88px] gap-2 items-center"><span className="text-xs text-muted-foreground">Repas</span><span className="text-xs text-muted-foreground">%</span><span className="text-xs text-muted-foreground">Dès (h)</span>
      {draft.slots.map((slot, index) => <div key={slot.id} className="contents">
        <Input aria-label={`Nom ${index + 1}`} value={slot.label} disabled={disabled} onChange={e => setDraft(d => ({ ...d, slots: d.slots.map((s, i) => i === index ? { ...s, label: e.target.value } : s) }))} />
        <Input type="text" inputMode="decimal" aria-label={`Part ${index + 1}`} value={slot.percent} disabled={disabled} onFocus={e => e.target.select()} onChange={e => { const val = parseFloat(e.target.value.replace(",", ".")) || 0; setDraft(d => ({ ...d, slots: d.slots.map((s, i) => i === index ? { ...s, percent: val } : s) })); }} />
        <Input type="time" step={60} className="px-1 text-center text-xs" aria-label={`Heure ${index + 1}`}  value={`${String(Math.floor(slot.startHour)).padStart(2, "0")}:${String(Math.round((slot.startHour % 1) * 60)).padStart(2, "0")}`}  disabled={disabled || index === 0}  onChange={e => {    const [h, m] = e.target.value.split(":").map(Number);    const val = (h || 0) + (m || 0) / 60;    setDraft(d => ({ ...d, slots: d.slots.map((s, i) => i === index ? { ...s, startHour: val } : s) }));}} />        
      </div>)}
    </div>
    <p className={`text-xs ${validSlots(draft.slots) ? "text-muted-foreground" : "text-destructive"}`}>Total : {Number(total.toFixed(2))} / 100 % · heures croissantes, premier créneau à 0 h</p>
    <Button disabled={disabled || !validSlots(draft.slots)} onClick={() => void save(draft)}><Save className="h-4 w-4" />Enregistrer la répartition</Button>
  </div>;
}
