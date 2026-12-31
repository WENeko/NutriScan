import { resolveFoodItem, type ResolvedFoodItem } from "@/services/hybrid/nutritionResolver";
import type { CustomNutrientDef } from "./nutrients-helpers";

export interface LocalParsedFoodItem {
  name: string;
  quantity: string;
  calories: number;
  proteins: number;
  carbs: number;
  fats: number;
  protDensity: number;
  carbsDensity: number;
  fatsDensity: number;
  nutritionSource: string;
  isCustom?: boolean;
  isCooked?: boolean;
  unitCount?: number;
  unitWeightG?: number;
  unitLabel?: string;
  [key: string]: unknown;
}

export interface LocalTextParseResult {
  items: LocalParsedFoodItem[];
  unresolved: string[];
  suggestedName: string;
}

const UNIT_WEIGHTS: Record<string, number> = {
  cas: 15, "càs": 15, "cuillère à soupe": 15, "cuillere a soupe": 15,
  cac: 5, "càc": 5, "cuillère à café": 5, "cuillere a cafe": 5,
  tranche: 35, tranches: 35,
  oeuf: 50, oeufs: 50, "œuf": 50, "œufs": 50,
  pot: 125, pots: 125, yaourt: 125, yaourts: 125,
  verre: 200, verres: 200, tasse: 150, tasses: 150,
  pomme: 150, pommes: 150, banane: 120, bananes: 120,
  poignee: 30, poignée: 30, canette: 330,
};

const WORD_NUMBERS: Record<string, number> = {
  un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, demi: 0.5, demie: 0.5,
};

export function parseFoodLine(raw: string) {
  let line = raw.trim();
  if (!line || line.length < 2) return null;

  const isCooked = /\b(cuit|cuite|cuits|cuites)\b/i.test(line);

  let weightG = 0;
  let unitCount: number | undefined;
  let unitWeightG: number | undefined;
  let unitLabel: string | undefined;
  let name = line;

  // 1. Nombre + g / ml / cl / dl (ex: 150g poulet, 200ml lait)
  let m = line.match(/^(\d+(?:[.,]\d+)?)\s*(g|gr|grammes?|ml|cl|dl)\b(?:\s+(?:de\s+|d['’]\s*)?)?(.*)$/i);
  if (m) {
    const val = parseFloat(m[1].replace(",", "."));
    const unit = m[2].toLowerCase();
    weightG = unit === "cl" ? val * 10 : unit === "dl" ? val * 100 : val;
    name = m[3];
  }

  // 2. Quantité + unité courante (ex: 2 oeufs, 1 càs huile, 2 tranches de pain)
  if (!weightG) {
    m = line.match(/^(?:(\d+(?:[.,]\d+)?)|(un|une|deux|trois|quatre|cinq|demi|demie))\s+(?:x\s+)?(càs|cas|càc|cac|cuillères?\s+à\s+(?:soupe|café)|tranches?|oeufs?|œufs?|pots?|yaourts?|verres?|tasses?|poignées?|pommes?|bananes?)\b(?:\s+(?:de\s+|d['’]\s*)?)?(.*)$/i);
    if (m) {
      const count = m[1] ? parseFloat(m[1].replace(",", ".")) : WORD_NUMBERS[m[2].toLowerCase()] || 1;
      const u = m[3].toLowerCase().replace(/\s+/g, " ");
      const baseW = Object.entries(UNIT_WEIGHTS).find(([k]) => u.includes(k))?.[1] || 100;
      unitCount = count;
      unitWeightG = baseW;
      unitLabel = u;
      weightG = count * baseW;
      name = m[4] && m[4].trim() ? m[4] : m[3];
    }
  }

  // 3. Multiplicateur simple (ex: 2 bananes, 1 avocat)
  if (!weightG) {
    m = line.match(/^(?:(\d+(?:[.,]\d+)?)|(un|une|deux|trois|quatre|cinq|demi|demie))\s+(?:x\s+)?(.*)$/i);
    if (m) {
      const count = m[1] ? parseFloat(m[1].replace(",", ".")) : WORD_NUMBERS[m[2].toLowerCase()] || 1;
      const rest = m[3].trim();
      const firstWord = rest.split(/\s+/)[0].toLowerCase();
      const baseW = UNIT_WEIGHTS[firstWord] || 100;
      unitCount = count;
      unitWeightG = baseW;
      unitLabel = "unité";
      weightG = count * baseW;
      name = rest;
    }
  }

  // 4. Poids en fin de libellé (ex: Riz basmati 150g ou Blanc de poulet : 120)
  if (!weightG) {
    m = line.match(/^(.*?)\s*[:=-]?\s*(\d+(?:[.,]\d+)?)\s*(?:g|gr|grammes?|ml)?$/i);
    if (m && m[1].trim() && isNaN(Number(m[1].trim()))) {
      name = m[1];
      weightG = parseFloat(m[2].replace(",", "."));
    }
  }

  if (!weightG || weightG <= 0) weightG = 100;

  // Nettoyage des préfixes et cuissons
  name = name
    .replace(/^(?:de\s+|d['’]\s*|d\s+|du\s+|des\s+|le\s+|la\s+|les\s+|un\s+|une\s+)/i, "")
    .replace(/\s*\b(cuit|cuite|cuits|cuites|cru|crue|crus|crues)\b/gi, "")
    .replace(/[:=-]+$/, "")
    .replace(/[()]/g, "")
    .trim();

  if (name.toLowerCase() === "nature" && unitLabel?.includes("yaourt")) {
    name = "yaourt nature";
  }
  if (!name && unitLabel) name = unitLabel;

  return { name, weightG: Math.round(weightG), isCooked, unitCount, unitWeightG, unitLabel };
}

export async function parseLocalTextMeal(
  text: string,
  options: {
    customFoods?: any[];
    customNutrients?: CustomNutrientDef[];
  } = {}
): Promise<LocalTextParseResult> {
  const lines = text
    .split(/[\n\r,+;]+/)
    .map((l) => l.trim())
    .filter((l) => l.length >= 2);

  const items: LocalParsedFoodItem[] = [];
  const unresolved: string[] = [];

  for (const line of lines) {
    const parsed = parseFoodLine(line);
    if (!parsed || !parsed.name) continue;

    const resolved = await resolveFoodItem(
      {
        name: parsed.name,
        weightG: parsed.weightG,
        unitCount: parsed.unitCount,
        unitWeightG: parsed.unitWeightG,
        unitLabel: parsed.unitLabel,
      },
      {
        customFoods: options.customFoods || [],
        customNutrients: options.customNutrients || [],
      }
    );

    if (!resolved || resolved.source === "unresolved") {
      unresolved.push(parsed.name);
      continue;
    }

    const weight = Math.max(1, Math.round(resolved.estimated_weight_g || parsed.weightG));
    const proteins = resolved.proteins || 0;
    const carbs = resolved.carbs || 0;
    const fats = resolved.fats || 0;
    const calories = resolved.calories || Math.round(proteins * 4 + carbs * 4 + fats * 9);

    items.push({
      ...resolved,
      name: resolved.name || parsed.name,
      quantity: `${weight}g`,
      calories,
      proteins,
      carbs,
      fats,
      protDensity: proteins / weight,
      carbsDensity: carbs / weight,
      fatsDensity: fats / weight,
      nutritionSource: resolved.source,
      isCustom: resolved.source === "library",
      isCooked: parsed.isCooked,
      unitCount: parsed.unitCount,
      unitWeightG: parsed.unitWeightG,
      unitLabel: parsed.unitLabel,
    });
  }

  const suggestedName = items.length > 0 ? items.slice(0, 2).map((it) => it.name).join(", ") : "Repas rapide";

  return { items, unresolved, suggestedName };
}
