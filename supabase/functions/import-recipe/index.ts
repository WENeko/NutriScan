import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { createClient } from "npm:@supabase/supabase-js@2";
import { z } from "npm:zod@3";
import { extractRecipe, validateRecipeUrl } from "./recipe.ts";
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
Deno.serve(async req => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Méthode non autorisée" }, 405);
  const auth = req.headers.get("Authorization");
  if (!auth?.startsWith("Bearer ")) return json({ error: "Connexion requise" }, 401);
  const client = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: auth } } });
  const { data, error } = await client.auth.getClaims(auth.slice(7));
  if (error || !data?.claims?.sub) return json({ error: "Connexion requise" }, 401);
  let body: unknown;
  try { body = await req.json(); } catch { return json({ error: "Requête invalide" }, 400); }
  const parsed = z.object({ url: z.string().trim().url().max(2000) }).safeParse(body);
  if (!parsed.success) return json({ error: "Lien de recette invalide", fields: parsed.error.flatten().fieldErrors }, 400);
  try {
    let url = validateRecipeUrl(parsed.data.url);
    for (let redirect = 0; redirect <= 3; redirect++) {
      const response = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(12000), headers: { Accept: "text/html" } });
      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get("location");
        await response.body?.cancel();
        if (!location) throw new Error("Redirection invalide.");
        url = validateRecipeUrl(new URL(location, url).href);
        continue;
      }
      if (!response.ok || !response.headers.get("content-type")?.includes("text/html")) {
        await response.body?.cancel();
        throw new Error("Le site ne permet pas de lire cette recette.");
      }
      const reader = response.body?.getReader();
      if (!reader) throw new Error("Page vide.");
      const decoder = new TextDecoder();
      let html = "", bytes = 0;
      try {
        while (true) {
          const part = await reader.read();
          if (part.done) break;
          bytes += part.value.length;
          if (bytes > 3_000_000) throw new Error("Page trop volumineuse.");
          html += decoder.decode(part.value, { stream: true });
        }
        html += decoder.decode();
      } finally { await reader.cancel(); }
      return json({ ...extractRecipe(html), sourceUrl: url.href });
    }
    throw new Error("Trop de redirections.");
  } catch (e) {
    return json({ error: e instanceof Error && e.name !== "TimeoutError" ? e.message : "Le site ne répond pas. Réessayez ou copiez les ingrédients." }, 422);
  }
});
