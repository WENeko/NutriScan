import { Capacitor } from "@capacitor/core";
import { Clipboard } from "@capacitor/clipboard";
import { Share } from "@capacitor/share";
import { MAX_DECOMPRESSED_BYTES, MealShareError, type EncodedSharedMeal } from "@/utils/meal-sharing";
import { deliverReportFile, shareReportFile } from "./report-file";

/** Only ever called from an explicit tap; the clipboard is never polled. */
export async function readMealClipboard(): Promise<string> {
  return (await Clipboard.read()).value ?? "";
}

export const copyMealText = (text: string) => Clipboard.write({ string: text });

export const canShareMealText = () => Capacitor.isNativePlatform() || typeof navigator.share === "function";

export async function shareMealText(text: string) {
  try {
    await Share.share({ text, dialogTitle: "Partager le repas" });
  } catch (e) {
    if (!/cancel|abort/i.test(`${(e as Error)?.name} ${(e as Error)?.message}`)) throw e;
  }
}

export async function exportMealFile(encoded: EncodedSharedMeal, name: string) {
  const slug = name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").slice(0, 40).toLowerCase();
  const filename = `${slug || "repas"}.nutrimeal`;
  const blob = new Blob([encoded.block], { type: "application/octet-stream" });
  if (!Capacitor.isNativePlatform()) return void (await deliverReportFile(blob, filename));
  try {
    await shareReportFile(blob, filename, "Repas NutriScan", "Partager le repas");
  } catch (e) {
    if (!/cancel|abort/i.test((e as Error)?.message ?? "")) throw e;
  }
}

/** Reads a .nutrimeal opened from another app, stopping as soon as the size cap is passed. */
export async function readMealFile(source: Blob | string): Promise<string> {
  const stream = typeof source === "string"
    ? (await fetch(Capacitor.convertFileSrc(source))).body
    : source.stream();
  if (!stream) throw new MealShareError("corrupted", "Fichier illisible.");
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let size = 0, text = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) return text + decoder.decode();
    size += value.byteLength;
    if (size > MAX_DECOMPRESSED_BYTES) {
      await reader.cancel();
      throw new MealShareError("too_large", "Fichier .nutrimeal trop volumineux.");
    }
    text += decoder.decode(value, { stream: true });
  }
}
