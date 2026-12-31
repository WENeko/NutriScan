import { safeNutrient } from "@/utils/nutrient-value";

/** Elemental fraction of common supplement forms, from molar masses of the pure (anhydrous unless stated) compound. */
export const COMPOUNDS = [
  { id: "mg-bisglycinate", label: "Bisglycinate de magnésium", nutrient: "magnesium_mg", element: "magnésium", percent: 14.1 },
  { id: "mg-citrate", label: "Citrate de magnésium", nutrient: "magnesium_mg", element: "magnésium", percent: 16.2 },
  { id: "mg-malate", label: "Malate de magnésium", nutrient: "magnesium_mg", element: "magnésium", percent: 15.5 },
  { id: "mg-taurate", label: "Taurate de magnésium", nutrient: "magnesium_mg", element: "magnésium", percent: 8.9 },
  { id: "mg-threonate", label: "L-thréonate de magnésium", nutrient: "magnesium_mg", element: "magnésium", percent: 8.3 },
  { id: "mg-oxide", label: "Oxyde de magnésium", nutrient: "magnesium_mg", element: "magnésium", percent: 60.3 },
  { id: "zn-bisglycinate", label: "Bisglycinate de zinc", nutrient: "zinc_mg", element: "zinc", percent: 30.6 },
  { id: "zn-citrate", label: "Citrate de zinc", nutrient: "zinc_mg", element: "zinc", percent: 34.2 },
  { id: "zn-gluconate", label: "Gluconate de zinc", nutrient: "zinc_mg", element: "zinc", percent: 14.3 },
  { id: "zn-picolinate", label: "Picolinate de zinc", nutrient: "zinc_mg", element: "zinc", percent: 21.1 },
  { id: "fe-bisglycinate", label: "Bisglycinate de fer", nutrient: "iron_mg", element: "fer", percent: 27.4 },
  { id: "fe-fumarate", label: "Fumarate de fer", nutrient: "iron_mg", element: "fer", percent: 32.9 },
  { id: "ca-carbonate", label: "Carbonate de calcium", nutrient: "calcium_mg", element: "calcium", percent: 40 },
  { id: "ca-citrate", label: "Citrate de calcium", nutrient: "calcium_mg", element: "calcium", percent: 24.1 },
  { id: "k-chloride", label: "Chlorure de potassium", nutrient: "potassium_mg", element: "potassium", percent: 52.4 },
  { id: "k-citrate", label: "Citrate de potassium", nutrient: "potassium_mg", element: "potassium", percent: 38.3 },
] as const;

/** Milligrams of the element in a compound, to 0.1 mg. */
export function elementalMg(compoundMg: number, percent: number): number {
  return Math.round(safeNutrient(compoundMg) * Math.min(100, safeNutrient(percent)) / 10) / 10;
}
