import { useEffect, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { Bell, Plus, Trash2 } from "lucide-react";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Switch } from "./ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./ui/select";
import { cloudRepository } from "@/services/local-db/cloud-repository";
import { toast } from "@/hooks/use-toast";
import { INTAKE_CHANGED, loadIntakeReminders, storeIntakeReminders, syncIntakeNotifications, requestIntakePermission, validateIntake, type IntakeReminder } from "@/services/intakeReminders";

const DAYS = ["Dim", "Lun", "Mar", "Mer", "Jeu", "Ven", "Sam"];
const newSlot = () => ({ id: crypto.randomUUID(), time: "08:00", quantity: "1", unit: "gélule(s)" });
export default function IntakeRemindersSettings({ userId, initialName = "", foodId, onClose }: { userId: string; initialName?: string; foodId?: string; onClose?: () => void }) {
  const [reminders, setReminders] = useState<IntakeReminder[]>([]);
  const [draft, setDraft] = useState<IntakeReminder | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [foods, setFoods] = useState<{ id: string; name: string }[]>([]);
  useEffect(() => {
    let alive = true;
    void Promise.resolve(cloudRepository.from("custom_foods").select("*").eq("user_id", userId).order("name"))
      .then(({ data }) => { if (alive && data) setFoods(data as any); }).catch(() => undefined);
    return () => { alive = false; };
  }, [userId]);
  const makeDraft = () => ({ id: crypto.randomUUID(), name: initialName, foodId, enabled: true, days: [1, 2, 3, 4, 5, 6, 0], slots: [newSlot()], note: "" });
  useEffect(() => {
    let alive = true;
    setLoading(true); setFailed(false);
    loadIntakeReminders(userId).then(items => {
      if (!alive) return;
      setReminders(items);
      if (initialName) setDraft(items.find(r => r.foodId === foodId) ?? makeDraft());
    }).catch(() => { if (alive) { setFailed(true); toast({ title: "Rappels indisponibles", description: "Fermez puis rouvrez ce menu pour réessayer.", variant: "destructive" }); } })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [userId, initialName, foodId]);

  const persist = async (items: IntakeReminder[], askPermission = false) => {
    setBusy(true);
    try {
      await storeIntakeReminders(userId, items);
      setReminders(items); setDraft(null);
      let granted = true;
      if (askPermission) granted = await requestIntakePermission();
      await syncIntakeNotifications(userId);
      window.dispatchEvent(new Event(INTAKE_CHANGED));
      toast({ title: "Rappels enregistrés", description: Capacitor.getPlatform() !== "android" ? "Notifications disponibles dans l’application Android." : !granted ? "Autorisez les notifications dans les autorisations de l’appareil." : undefined });
    } catch (error) {
      toast({ title: "Vérifiez vos rappels", description: error instanceof Error ? error.message : "Enregistrement ou planification impossible. Réessayez.", variant: "destructive" });
    } finally { setBusy(false); }
  };
  const save = () => {
    if (!draft) return;
    try { validateIntake(draft); } catch (error) { toast({ title: "Prise incomplète", description: (error as Error).message, variant: "destructive" }); return; }
    void persist([...reminders.filter(r => r.id !== draft.id), draft], draft.enabled);
  };
  return <section className="bg-card rounded-2xl p-5 shadow-card space-y-4" aria-label="Rappels de prises">
    <div className="flex items-center gap-2"><Bell className="w-4 h-4 text-primary" /><h2 className="font-display font-semibold">Rappels de prises</h2></div>
    <p className="text-xs text-muted-foreground">Compléments et médicaments · chaque horaire possède sa quantité. Respectez votre prescription : ces rappels ne remplacent pas un avis médical.</p>
    {Capacitor.getPlatform() !== "android" && <p className="text-xs text-muted-foreground">Les notifications sont disponibles dans l’application Android.</p>}
    {loading ? <p role="status">Chargement des rappels…</p> : failed ? <p role="alert">Impossible de lire les rappels enregistrés.</p> : draft ? <div className="space-y-3">
      <label className="block text-xs">Nom du complément ou médicament<Input value={draft.name} onChange={e => setDraft({ ...draft, name: e.target.value })} maxLength={100} /></label>
      {(foods.length > 0 || draft.foodId) && <div className="space-y-1 text-xs"><span id="intake-food">Fiche de la bibliothèque</span>
        <Select value={draft.foodId ?? "none"} onValueChange={id => setDraft({ ...draft, foodId: id === "none" ? undefined : id, name: draft.name || foods.find(f => f.id === id)?.name || "" })}>
          <SelectTrigger aria-labelledby="intake-food"><SelectValue placeholder="Fiche liée" /></SelectTrigger>
          <SelectContent><SelectItem value="none">Aucune (sans apports)</SelectItem>{foods.map(f => <SelectItem key={f.id} value={f.id}>{f.name}</SelectItem>)}</SelectContent>
        </Select>
        <p className="text-muted-foreground">Ses micronutriments sont ajoutés à votre journée à chaque prise validée.</p></div>}
      <div className="flex gap-1 flex-wrap">{[1, 2, 3, 4, 5, 6, 0].map(day => <Button key={day} size="sm" variant={draft.days.includes(day) ? "default" : "outline"} aria-pressed={draft.days.includes(day)} onClick={() => setDraft({ ...draft, days: draft.days.includes(day) ? draft.days.filter(d => d !== day) : [...draft.days, day] })}>{DAYS[day]}</Button>)}</div>
      {draft.slots.map((slot, index) => <fieldset key={slot.id} className="rounded-xl bg-muted p-3 space-y-2">
        <legend className="text-xs font-semibold">Prise {index + 1}</legend>
        <div className="grid grid-cols-2 gap-2">
          <label className="text-xs">Heure<Input type="time" value={slot.time} onChange={e => setDraft({ ...draft, slots: draft.slots.map(s => s.id === slot.id ? { ...s, time: e.target.value } : s) })} /></label>
          <label className="text-xs">Quantité<Input inputMode="decimal" value={slot.quantity} onFocus={e => { if (Number(e.target.value) === 0) e.target.select(); }} onChange={e => { if (/^[\d.,]*$/.test(e.target.value)) setDraft({ ...draft, slots: draft.slots.map(s => s.id === slot.id ? { ...s, quantity: e.target.value } : s) }); }} /></label>
          <label className="text-xs col-span-2">Unité<Input value={slot.unit} maxLength={30} onChange={e => setDraft({ ...draft, slots: draft.slots.map(s => s.id === slot.id ? { ...s, unit: e.target.value } : s) })} placeholder="gélule(s), comprimé(s), ml…" /></label>
        </div>
        <Button size="sm" variant="ghost" disabled={draft.slots.length === 1} onClick={() => setDraft({ ...draft, slots: draft.slots.filter(s => s.id !== slot.id) })}>Supprimer cet horaire</Button>
      </fieldset>)}
      <Button variant="outline" disabled={draft.slots.length >= 12} onClick={() => setDraft({ ...draft, slots: [...draft.slots, { ...newSlot(), time: "20:00" }] })}><Plus className="w-4 h-4 mr-1" />Ajouter un horaire</Button>
      <label className="block text-xs">Consigne facultative<Input value={draft.note} maxLength={150} onChange={e => setDraft({ ...draft, note: e.target.value })} placeholder="Pendant le repas…" /></label>
      <div className="flex gap-2"><Button disabled={busy} onClick={save}>Enregistrer le rappel</Button><Button variant="outline" disabled={busy} onClick={() => setDraft(null)}>Annuler</Button></div>
    </div> : <>
      {!reminders.length && <p className="text-sm text-muted-foreground">Aucun rappel de prise.</p>}
      {reminders.map(reminder => <div key={reminder.id} className="rounded-xl bg-muted p-3 space-y-2">
        <div className="flex gap-2 items-center"><span className="font-semibold text-sm flex-1">{reminder.name}</span><Switch aria-label={`Activer ${reminder.name}`} checked={reminder.enabled} disabled={busy} onCheckedChange={enabled => void persist(reminders.map(r => r.id === reminder.id ? { ...r, enabled } : r), enabled)} /></div>
        <p className="text-xs text-muted-foreground">{[1, 2, 3, 4, 5, 6, 0].filter(d => reminder.days.includes(d)).map(d => DAYS[d]).join(" · ")}{!reminder.enabled && " · En pause"}</p>
        {reminder.slots.map(slot => <p key={slot.id} className="text-sm">{slot.time} · {slot.quantity} {slot.unit}</p>)}
        <div className="flex gap-2"><Button size="sm" variant="outline" disabled={busy} onClick={() => setDraft(reminder)}>Modifier {reminder.name}</Button><Button size="sm" variant="ghost" disabled={busy} aria-label={`Supprimer ${reminder.name}`} onClick={() => { if (window.confirm(`Supprimer le rappel ${reminder.name} ?`)) void persist(reminders.filter(r => r.id !== reminder.id)); }}><Trash2 className="w-4 h-4" /></Button></div>
      </div>)}
      <Button disabled={busy || reminders.length >= 30} onClick={() => setDraft(makeDraft())}><Plus className="w-4 h-4 mr-1" />Ajouter un rappel</Button>
    </>}
    {onClose && <Button variant="outline" disabled={busy} onClick={onClose}>Retour à la bibliothèque</Button>}
  </section>;
}