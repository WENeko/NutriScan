import { useCallback, useEffect, useState } from "react";
import { Loader2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Drawer, DrawerContent, DrawerDescription, DrawerFooter, DrawerHeader, DrawerTitle } from "@/components/ui/drawer";
import { Input } from "@/components/ui/input";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { toast } from "@/hooks/use-toast";
import { useBackHandler } from "@/lib/backNavigation";
import { getLocalDateTimeString, localDateTimeToISO } from "@/lib/numeric-input";
import { cloudRepository } from "@/services/local-db/cloud-repository";
import { saveMealWithDualWrite } from "@/services/mealPersistenceService";
import { decodeSharedMealInput, MAX_PORTION_PCT, MIN_PORTION_PCT, resizeSharedItem, scaleSharedMeal, type SharedMealItem } from "@/utils/meal-sharing";
import { NUTRIENTS_STD_LIST } from "@/utils/nutrition-logic";
import type { CustomNutrientDef } from "@/utils/nutrients-helpers";
import NumericInput from "./NumericInput";

interface Row { original: SharedMealItem; weight: number }
interface Props { userId: string; raw: string; onClose: () => void; onSaved: () => void }

const format = (v: number) => v.toLocaleString("fr-FR", { maximumFractionDigits: 2 });

export default function MealImportSheet({ userId, raw, onClose, onSaved }: Props) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [name, setName] = useState("");
  const [defs, setDefs] = useState<CustomNutrientDef[]>([]);
  const [ignored, setIgnored] = useState(0);
  const [portion, setPortion] = useState(100);
  const [when, setWhen] = useState(getLocalDateTimeString());
  const [favorite, setFavorite] = useState(false);
  const [busy, setBusy] = useState(false);
  useBackHandler(useCallback(() => { onClose(); return true; }, [onClose]));

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const { data } = await cloudRepository.from("profiles").select("custom_nutrients").eq("user_id", userId).maybeSingle();
        const known = (Array.isArray(data?.custom_nutrients) ? data.custom_nutrients : []) as unknown as CustomNutrientDef[];
        const { meal, ignoredCustomKeys } = await decodeSharedMealInput(raw, known.map((d) => d.key));
        if (cancelled) return;
        setDefs(known);
        setIgnored(ignoredCustomKeys.length);
        setName(meal.name);
        setRows(meal.items.map((original) => ({ original, weight: original.weight_g })));
      } catch (e) {
        if (cancelled) return;
        toast({ title: "Repas non importé", description: (e as Error).message, variant: "destructive" });
        onClose();
      }
    })();
    return () => { cancelled = true; };
  }, [raw, userId, onClose]);

  const scaled = rows && scaleSharedMeal({ v: 1, name, items: rows.map((r) => resizeSharedItem(r.original, r.weight)) }, portion);
  const move = (pct: number) => setPortion(Math.min(MAX_PORTION_PCT, Math.max(MIN_PORTION_PCT, pct)));
  const micros = scaled ? [...NUTRIENTS_STD_LIST, ...defs].flatMap(({ key, label, unit }) => {
    const values = scaled.items.map((i) => i.nutrients_std[key] ?? i.nutrients_custom?.[key]).filter((v): v is number => v !== undefined);
    return values.length ? [{ key, label, unit, value: values.reduce((a, b) => a + b, 0) }] : [];
  }) : [];
  const invalid = !rows?.length || !name.trim() || !when || rows.some((r) => r.original.weight_g > 0 && r.weight <= 0);

  const save = async () => {
    if (!scaled || invalid) return;
    setBusy(true);
    try {
      await saveMealWithDualWrite({
        userId,
        mealData: {
          meal_name: name.trim(), total_calories: scaled.totals.calories, total_proteins: scaled.totals.proteins,
          total_carbs: scaled.totals.carbs, total_fats: scaled.totals.fats,
          timestamp: localDateTimeToISO(when), source: "shared", is_favorite: favorite,
        },
        items: scaled.items.map((i) => ({
          ...i.nutrients_std, ...i.nutrients_custom,
          name: i.name, calories: i.calories, proteins: i.proteins, carbs: i.carbs, fats: i.fats,
          quantity: i.weight_g, unit_count: i.unit_count, unit_label: i.unit_label, unit_weight_g: i.unit_weight_g,
          micro_sources: Object.fromEntries(Object.keys({ ...i.nutrients_std, ...i.nutrients_custom }).map((k) => [k, "shared"])),
        })),
      });
      toast({ title: "Repas importé !" });
      onSaved();
      onClose();
    } catch {
      setBusy(false);
      toast({ title: "Repas non enregistré", description: "Réessayez.", variant: "destructive" });
    }
  };

  return (
    <Drawer open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DrawerContent className="max-h-[92dvh]">
        <DrawerHeader className="pb-2 text-left">
          <DrawerTitle className="font-display">Importer un repas</DrawerTitle>
          <DrawerDescription className="text-xs">Vérifiez et ajustez avant d’enregistrer.</DrawerDescription>
        </DrawerHeader>
        {!scaled || !rows ? <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div> : <>
          <div data-vaul-no-drag className="space-y-4 overflow-y-auto px-4 pb-2">
            <Input value={name} maxLength={160} onChange={(e) => setName(e.target.value)} aria-label="Nom du repas" className="h-11 rounded-xl font-semibold" />
            <p data-testid="import-totals" className="rounded-xl bg-accent p-3 text-sm"><strong className="text-primary">{scaled.totals.calories} kcal</strong> · P {format(scaled.totals.proteins)} g · G {format(scaled.totals.carbs)} g · L {format(scaled.totals.fats)} g</p>
            <div>
              <div className="mb-3 flex justify-between text-sm font-semibold"><span>Portion</span><span className="tabular-nums text-primary">{portion} %</span></div>
              <Slider min={MIN_PORTION_PCT} max={MAX_PORTION_PCT} step={5} value={[portion]} onValueChange={([v]) => move(v)} aria-label="Portion" />
              <div className="mt-3 grid grid-cols-4 gap-2">
                {[["−20 %", portion - 20], ["50 %", 50], ["100 %", 100], ["+20 %", portion + 20]].map(([label, value]) =>
                  <Button key={label} variant="outline" className="h-10 rounded-xl px-1 text-xs" onClick={() => move(value as number)}>{label}</Button>)}
              </div>
            </div>
            <ul className="divide-y divide-border">
              {scaled.items.map((item, i) => <li key={i} className="flex items-center gap-2 py-2">
                <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{item.name}</p><p className="text-xs text-muted-foreground">{item.calories} kcal</p></div>
                {rows[i].original.weight_g > 0 && <label className="flex items-center gap-1 text-xs text-muted-foreground">
                  <span className="sr-only">Poids de {item.name}</span>
                  <NumericInput value={rows[i].weight > 0 ? item.weight_g : 0} onChange={(v) => setRows(rows.map((r, j) => j === i ? { ...r, weight: Math.max(0, v) / (portion / 100) } : r))} className="h-10 w-20 rounded-lg text-center text-sm" />g
                </label>}
                <Button variant="ghost" size="icon" aria-label={`Retirer ${item.name}`} onClick={() => setRows(rows.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4 text-muted-foreground" /></Button>
              </li>)}
            </ul>
            {micros.length > 0 && <details className="text-sm">
              <summary className="cursor-pointer py-2 font-semibold">Micronutriments ({micros.length})</summary>
              <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs">{micros.map((m) => <div key={m.key} className="flex justify-between gap-2"><dt className="truncate text-muted-foreground">{m.label}</dt><dd className="shrink-0 tabular-nums">{format(m.value)} {m.unit}</dd></div>)}</dl>
            </details>}
            {ignored > 0 && <p className="text-xs text-muted-foreground">{ignored} nutriment{ignored > 1 ? "s" : ""} non suivi{ignored > 1 ? "s" : ""} dans votre profil, ignoré{ignored > 1 ? "s" : ""}.</p>}
            <label className="block text-sm font-semibold">Date et heure
              <Input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} className="mt-1 h-11 rounded-xl font-normal" />
            </label>
            <label className="flex min-h-11 items-center justify-between text-sm font-semibold">Ajouter aux favoris<Switch checked={favorite} onCheckedChange={setFavorite} /></label>
          </div>
          <DrawerFooter className="pb-[calc(1rem+env(safe-area-inset-bottom))]">
            <Button className="h-11 rounded-xl" disabled={busy || invalid} onClick={() => void save()}>Enregistrer le repas</Button>
          </DrawerFooter>
        </>}
      </DrawerContent>
    </Drawer>
  );
}
