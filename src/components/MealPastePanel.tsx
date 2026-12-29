import { useRef, useState } from "react";
import { ClipboardPaste, FileUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/hooks/use-toast";
import { readMealClipboard, readMealFile } from "@/services/mealSharing";
import { openSharedMeal } from "@/services/widgetDeepLinks";
import { extractSharedMealToken } from "@/utils/meal-sharing";

export default function MealPastePanel() {
  const [text, setText] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  const paste = async () => {
    try {
      const value = await readMealClipboard();
      if (extractSharedMealToken(value)) openSharedMeal(value);
      else toast({ title: "Aucun repas dans le presse-papiers", description: "Copiez le message reçu en entier, puis réessayez." });
    } catch {
      toast({ title: "Presse-papiers inaccessible", description: "Collez le message dans le champ ci-dessous." });
    }
  };
  const pick = async (file?: File) => {
    if (!file) return;
    try { openSharedMeal(await readMealFile(file)); }
    catch (e) { toast({ title: "Fichier non importé", description: (e as Error).message, variant: "destructive" }); }
  };

  return (
    <div className="space-y-3">
      <Button className="h-12 w-full rounded-xl" onClick={() => void paste()}><ClipboardPaste className="mr-2 h-5 w-5" />Coller un repas</Button>
      <Textarea value={text} onChange={(e) => setText(e.target.value)} aria-label="Message du repas partagé" placeholder="Ou collez ici le message reçu…" className="min-h-20 rounded-xl" />
      {text.trim() && <Button variant="secondary" className="h-11 w-full rounded-xl" onClick={() => { openSharedMeal(text); setText(""); }}>Voir le repas</Button>}
      <input ref={fileRef} type="file" className="hidden" aria-label="Fichier de repas" onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ""; }} />
      <Button variant="outline" className="h-11 w-full rounded-xl" onClick={() => fileRef.current?.click()}><FileUp className="mr-2 h-4 w-4" />Ouvrir un fichier .nutrimeal</Button>
    </div>
  );
}
