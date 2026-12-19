/**
 * Garde-fou cru/cuit et choix alternatifs issus des catalogues officiels locaux (SQLite).
 * Sur photo, un féculent ou une légumineuse est vu CUIT : une fiche explicitement crue/sèche
 * est écartée au profit d'une fiche cuite, sinon convertie par le ratio de foisonnement.
 * Les fiches sans mention explicite restent inchangées (aucune supposition).
 */
import { searchLocalFoodCatalog, type LocalCatalogRecord } from "@/services/local-db/foodCatalogDb";
import { normalizeName } from "./foodReferenceTable";

export const RAW_TO_COOKED_RATIO = 2.5;
const COOKED_SUFFIX = " (cuit)";

const STARCH = /\b(riz|rice|pates|pasta|spaghettis?|macaronis?|penne|nouilles?|noodles?|semoule|couscous|quinoa|boulgour|bulgur|ble|orge|sarrasin|millet|polenta|lentilles?|lentils?|pois chiches?|chickpeas?|haricots?|beans?|feves?|flageolets?|pois casses?|split peas?|reis|teigwaren|linsen|kichererbsen|bohnen)\b/;
const NOT_STARCH = /\b(haricots? verts?|green beans?|snap|mungo germe|sprouts?|germes?|farine|flour|huile|oil|lait|milk|boisson|drink|sirop|syrup|galettes?|cakes?|souffle|puffed)\b/;
const COOKED = /\b(cuite?s?|cooked|boiled|bouillie?s?|gekocht|steamed|vapeur|canned|conserve|appertisee?s?|egouttee?s?|prepared)\b/;
const RAW = /\b(crue?s?|raw|sec|seche?s?|dry|dried|uncooked|roh|trocken|non cuite?s?)\b/;

export function isRawStarchName(name: string): boolean {
  const n = normalizeName(name);
  return STARCH.test(n) && !NOT_STARCH.test(n) && RAW.test(n) && !COOKED.test(n);
}

function toCooked(r: LocalCatalogRecord): LocalCatalogRecord {
  return {
    ...r,
    id: `${r.id}:cooked`,
    name: r.name + COOKED_SUFFIX,
    per100: Object.fromEntries(
      Object.entries(r.per100).map(([k, v]) => [k, typeof v === "number" ? Math.round((v / RAW_TO_COOKED_RATIO) * 100) / 100 : v]),
    ) as Record<string, number>,
  };
}

/** Applique le garde-fou à une liste de fiches (ordre conservé). Sans effet hors photo. */
export function guardCatalogHits(hits: LocalCatalogRecord[], fromImage: boolean): LocalCatalogRecord[] {
  if (!fromImage) return hits;
  const raw = hits.filter((h) => isRawStarchName(h.name));
  if (!raw.length) return hits;
  const hasCooked = hits.some((h) => {
    const n = normalizeName(h.name);
    return STARCH.test(n) && !NOT_STARCH.test(n) && COOKED.test(n);
  });
  return hasCooked ? hits.filter((h) => !raw.includes(h)) : hits.map((h) => (raw.includes(h) ? toCooked(h) : h));
}

export async function searchGuardedCatalog(name: string, limit: number, fromImage: boolean): Promise<LocalCatalogRecord[]> {
  const base = name.endsWith(COOKED_SUFFIX) ? name.slice(0, -COOKED_SUFFIX.length) : name;
  return guardCatalogHits(await searchLocalFoodCatalog(base, Math.max(limit, 12)), fromImage).slice(0, limit);
}

/** Jusqu'à 3 fiches alternatives locales, distinctes de l'aliment retenu. */
export async function suggestLocalChoices(name: string, fromImage: boolean, exclude: string[] = []): Promise<string[]> {
  const seen = new Set([name, ...exclude].map(normalizeName));
  const out: string[] = [];
  for (const h of await searchGuardedCatalog(name, 12, fromImage)) {
    const k = normalizeName(h.name);
    if (!k || seen.has(k) || h.name.length > 60) continue;
    seen.add(k);
    out.push(h.name);
    if (out.length === 3) break;
  }
  return out;
}

/** Fiche locale dont le nom correspond exactement au choix tapé (permutation sans réseau). */
export async function findLocalChoiceRecord(name: string, fromImage: boolean): Promise<LocalCatalogRecord | null> {
  const k = normalizeName(name);
  return (await searchGuardedCatalog(name, 12, fromImage)).find((h) => normalizeName(h.name) === k) ?? null;
}
