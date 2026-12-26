import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { z } from "npm:zod@3";
import { authenticate } from "../_shared/auth.ts";
import { AI_ACCESS_DENIED, hasAppAiAccess } from "../_shared/aiAccess.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

const Body = z.object({
  label: z.string().trim().min(1).max(100),
  unit: z.string().max(20).nullish(),
  goal: z.union([z.number(), z.string().max(30)]).nullish(),
  is_limit: z.boolean().nullish(),
  category: z.string().max(80).nullish(),
});

const SYSTEM_PROMPT = `Tu es un expert en nutrition. On te donne un micronutriment (ou complément) personnalisé suivi par un utilisateur.
Rédige une description TRÈS SYNTHÉTIQUE pour un tooltip, comme celles des micros standard :
- UNE seule phrase courte (max 100 caractères) sur le bienfait/impact principal.
- N'inclus PAS la quantité ou la limite journalière (elle est ajoutée automatiquement ailleurs).
- Pas de markdown, pas de guillemets.
Réponds UNIQUEMENT en JSON strict : { "description": "..." }`;

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const caller = await authenticate(req);
    if (!caller) return new Response(JSON.stringify({ error: "Non autorisé" }), { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    if (!await hasAppAiAccess(caller.client, caller.userId)) return new Response(JSON.stringify({ error: AI_ACCESS_DENIED }), { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    const parsedBody = Body.safeParse(await req.json().catch(() => null));
    if (!parsedBody.success) return new Response(JSON.stringify({ error: "Requête invalide", fields: parsedBody.error.flatten().fieldErrors }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    const { label, unit, goal, is_limit, category } = parsedBody.data;

    const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");
    if (!LOVABLE_API_KEY) throw new Error("LOVABLE_API_KEY is not configured");

    const userMsg = `Nutriment : ${label}
Unité : ${unit ?? "n/a"}
Catégorie : ${category ?? "n/a"}
Type d'objectif : ${is_limit ? "limite à ne pas dépasser" : "minimum à atteindre"}
Objectif quotidien fourni par l'utilisateur : ${goal != null && goal !== "" ? `${goal}${unit ?? ""}` : "non précisé (propose une valeur de référence usuelle si pertinent)"}`;

    const response = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${LOVABLE_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "google/gemini-2.5-flash",
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          { role: "user", content: userMsg },
        ],
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error("AI gateway error:", response.status, errorText);
      if (response.status === 429) {
        return new Response(JSON.stringify({ error: "Trop de requêtes, réessayez dans un moment." }),
          { status: 429, headers: { ...corsHeaders, "Content-Type": "application/json" } });
      }
      if (response.status === 402) {
        return new Response(JSON.stringify({ error: "Crédits IA insuffisants." }),
          { status: 402, headers: { ...corsHeaders, "Content-Type": "application/json" } });
      }
      return new Response(JSON.stringify({ error: "Erreur d'analyse IA" }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    const data = await response.json();
    const content = data.choices?.[0]?.message?.content || "";

    let description = "";
    try {
      const jsonMatch = content.match(/\{[\s\S]*\}/);
      const parsed = JSON.parse(jsonMatch ? jsonMatch[0] : content);
      description = String(parsed.description ?? "").trim();
    } catch {
      description = content.replace(/^["']|["']$/g, "").trim();
    }

    description = description.slice(0, 120);

    return new Response(JSON.stringify({ description }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (e) {
    console.error("describe-nutrient error:", e);
    return new Response(
      JSON.stringify({ error: e instanceof Error ? e.message : "Unknown error" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
