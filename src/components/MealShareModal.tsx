import { useCallback, useEffect, useState } from "react";
import { Copy, FileDown, Loader2, Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Drawer, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle } from "@/components/ui/drawer";
import { toast } from "@/hooks/use-toast";
import { useBackHandler } from "@/lib/backNavigation";
import { cloudRepository } from "@/services/local-db/cloud-repository";
import { canShareMealText, copyMealText, exportMealFile, shareMealText } from "@/services/mealSharing";
import { buildSharedMealFromRows, encodeSharedMeal, type EncodedSharedMeal } from "@/utils/meal-sharing";
import type { CustomNutrientDef } from "@/utils/nutrients-helpers";

interface Props {
  meal: { id: string; meal_name?: string | null };
  customDefs?: CustomNutrientDef[];
  onClose: () => void;
}

export default function MealShareModal({ meal, customDefs, onClose }: Props) {
  const [encoded, setEncoded] = useState<EncodedSharedMeal | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  useBackHandler(useCallback(() => { onClose(); return true; }, [onClose]));

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const { data, error: readError } = await cloudRepository.from("meal_items").select("*").eq("meal_id", meal.id);
        if (readError) throw readError;
        if (!data?.length) throw new Error("Ce repas ne contient aucun ingrédient.");
        const result = await encodeSharedMeal(buildSharedMealFromRows({ meal_name: meal.meal_name }, data, customDefs));
        const image = result.exceedsQrLimit ? null
          : await (await import("qrcode")).default.toDataURL(result.uri, { errorCorrectionLevel: "L", margin: 3, width: 1024 });
        if (!cancelled) { setEncoded(result); setQr(image); }
      } catch (e) {
        if (!cancelled) setError((e as Error)?.message || "Partage indisponible.");
      }
    })();
    return () => { cancelled = true; };
  }, [meal.id, meal.meal_name, customDefs]);

  const run = async (action: () => Promise<unknown>, done?: string) => {
    try { await action(); if (done) toast({ title: done }); }
    catch { toast({ title: "Partage impossible", description: "Essayez une autre option de partage.", variant: "destructive" }); }
  };
  const name = meal.meal_name || "Repas partagé";

  return (
    <Drawer open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DrawerContent className="max-h-[92dvh]">
        <DrawerHeader className="pb-2 text-left">
          <DrawerTitle className="font-display">Partager le repas</DrawerTitle>
          <DrawerDescription className="text-xs">{encoded?.summary ?? name}</DrawerDescription>
        </DrawerHeader>
        <div className="space-y-4 overflow-y-auto px-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
          {error ? <p role="alert" className="py-8 text-center text-sm text-destructive">{error}</p>
            : !encoded ? <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>
            : <>
              {qr ? <div className="text-center">
                <img src={qr} alt={`QR code du repas ${name}`} className="mx-auto aspect-square w-full max-w-[min(340px,48dvh)] rounded-xl" />
                <p className="mt-2 text-xs text-muted-foreground">À scanner depuis NutriScan, onglet « Scanner ».</p>
              </div> : <p className="rounded-xl bg-muted p-3 text-sm">Ce repas est trop détaillé pour un QR code. Envoyez plutôt le fichier.</p>}
              <div className="grid gap-2">
                {canShareMealText() && !encoded.exceedsQrLimit && <Button className="h-11 rounded-xl" onClick={() => void run(() => shareMealText(encoded.fullText))}><Share2 className="mr-2 h-4 w-4" />Partager</Button>}
                <Button variant={encoded.exceedsQrLimit ? "default" : "outline"} className="h-11 rounded-xl" onClick={() => void run(() => exportMealFile(encoded, name))}><FileDown className="mr-2 h-4 w-4" />Fichier .nutrimeal</Button>
                <Button variant="outline" className="h-11 rounded-xl" onClick={() => void run(() => copyMealText(encoded.fullText), "Repas copié")}><Copy className="mr-2 h-4 w-4" />Copier le texte</Button>
              </div>
            </>}
        </div>
      </DrawerContent>
    </Drawer>
  );
}
