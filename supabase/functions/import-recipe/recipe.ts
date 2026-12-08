// Fixed public publishers prevent user-controlled URLs from reaching private services.
export const RECIPE_HOSTS = ["marmiton.org", "750g.com", "cuisineaz.com", "cuisine.journaldesfemmes.fr", "bbcgoodfood.com", "allrecipes.com"];
export function validateRecipeUrl(value: string): URL {
  const url = new URL(value);
  const host = url.hostname.toLowerCase();
  if (url.protocol !== "https:" || url.username || url.password || (url.port && url.port !== "443") ||
      !RECIPE_HOSTS.some(domain => host === domain || host === `www.${domain}`)) {
    throw new Error("Lien HTTPS requis : Marmiton, 750g, CuisineAZ, Journal des Femmes, BBC Good Food ou Allrecipes.");
  }
  return url;
}
function text(value: unknown): string {
  return typeof value === "string" ? value.replace(/<[^>]*>/g, " ").replace(/&amp;/g, "&").replace(/&nbsp;/g, " ").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").trim() : "";
}
export function extractRecipe(html: string) {
  const find = (value: unknown, depth = 0): Record<string, unknown> | null => {
    if (!value || depth > 10 || typeof value !== "object") return null;
    if (Array.isArray(value)) {
      for (const child of value) { const result = find(child, depth + 1); if (result) return result; }
      return null;
    }
    const obj = value as Record<string, unknown>;
    const types = Array.isArray(obj["@type"]) ? obj["@type"] : [obj["@type"]];
    if (types.some(t => typeof t === "string" && (t === "Recipe" || t.endsWith("/Recipe")))) return obj;
    for (const child of Object.values(obj)) { const result = find(child, depth + 1); if (result) return result; }
    return null;
  };
  for (const match of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)) {
    if (!/\btype\s*=\s*["']application\/ld\+json["']/i.test(match[1])) continue;
    let recipe: Record<string, unknown> | null;
    try { recipe = find(JSON.parse(match[2])); } catch { continue; }
    if (!recipe) continue;
    const ingredients = Array.isArray(recipe.recipeIngredient) ? recipe.recipeIngredient.map(text).filter(Boolean) : [];
    if (!ingredients.length || ingredients.length > 100 || ingredients.some(i => i.length > 500)) continue;
    const yieldValue = Array.isArray(recipe.recipeYield) ? recipe.recipeYield[0] : recipe.recipeYield;
    const portions = Number(typeof yieldValue === "number" ? yieldValue : text(yieldValue).match(/^\s*(\d+(?:[.,]\d+)?)/)?.[1]?.replace(",", "."));
    return { name: text(recipe.name).slice(0, 200), ingredients, portions: portions >= 1 && portions <= 100 ? portions : null };
  }
  throw new Error("Aucune liste d’ingrédients structurée trouvée. Copiez les ingrédients dans la saisie texte de la recette.");
}
