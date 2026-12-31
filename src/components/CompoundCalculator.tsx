import { useState } from "react";
import { FlaskConical } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "@/hooks/use-toast";
import NumericInput from "./NumericInput";
import { COMPOUNDS, elementalMg } from "@/utils/compounds";

/** Turns a compound's weight into the element actually absorbed as a nutrient. */
export default function CompoundCalculator({ unitLabel, onApply }: { unitLabel: string; onApply: (nutrient: string, mg: number) => void }) {
  const [id, setId] = useState("");
  const [weight, setWeight] = useState(0);
  const [percent, setPercent] = useState(0);
  const compound = COMPOUNDS.find(c => c.id === id);
  const mg = elementalMg(weight, percent);
  return <section aria-label="Forme chimique" className="space-y-3 rounded-xl bg-muted p-3">
    <h3 className="flex items-center gap-1.5 text-xs font-semibold"><FlaskConical className="h-3.5 w-3.5 text-primary" />Forme chimique (facultatif)</h3>
    <Select value={id} onValueChange={next => { setId(next); setPercent(COMPOUNDS.find(c => c.id === next)!.percent); }}>
      <SelectTrigger aria-label="Composé" className="h-10 rounded-xl bg-card"><SelectValue placeholder="Choisir un composé" /></SelectTrigger>
      <SelectContent>{COMPOUNDS.map(c => <SelectItem key={c.id} value={c.id}>{c.label}</SelectItem>)}</SelectContent>
    </Select>
    {compound && <>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1"><Label className="text-xs text-muted-foreground">Composé (mg/{unitLabel})</Label><NumericInput value={weight} onChange={setWeight} className="h-10 rounded-xl bg-card" /></div>
        <div className="space-y-1"><Label className="text-xs text-muted-foreground">Teneur en {compound.element} (%)</Label><NumericInput value={percent} onChange={setPercent} className="h-10 rounded-xl bg-card" /></div>
      </div>
      <p className="text-xs text-muted-foreground">Teneur théorique du composé pur. Si l’étiquette en indique une autre, corrigez-la.</p>
      <Button type="button" variant="outline" className="h-10 w-full rounded-xl" disabled={!mg} onClick={() => {
        onApply(compound.nutrient, mg);
        toast({ title: `${mg.toLocaleString("fr-FR")} mg de ${compound.element} par ${unitLabel}` });
      }}>{mg ? `Appliquer ${mg.toLocaleString("fr-FR")} mg de ${compound.element}` : "Indiquez le poids du composé"}</Button>
    </>}
  </section>;
}
