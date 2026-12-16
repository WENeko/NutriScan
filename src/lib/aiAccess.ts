/**
 * Gestion de l'accès IA par utilisateur.
 *
 * Règle métier (validée avec l'utilisateur) :
 * - Si l'admin a activé `lovable_ai_enabled` pour l'utilisateur → l'IA passe par
 *   les edge functions Lovable (analyze-meal, describe-nutrient).
 * - Sinon → l'utilisateur utilise SA propre clé, auprès du fournisseur d'IA
 *   qu'il a sélectionné (table `ai_providers` + `user_provider_keys`), avec le
 *   modèle de son choix. Les fournisseurs sont gérés par l'admin (évolutif).
 *
 * Les valeurs sont mises en cache dans localStorage pour éviter une requête DB
 * à chaque analyse. `loadAiAccess` est appelé au login et après modification.
 */
import { cloudRepository as supabase } from "@/services/local-db/cloud-repository";

const LS_LOVABLE = "lovable_ai_enabled";
const LS_PROVIDER = "ai_provider_config";
const LS_ANY_READY = "ai_any_ready";

// Deux modes d'IA locale (sur l'appareil), aucune clé requise :
//  - "local"        = endpoint HTTP compatible OpenAI (ex: Ollama, LM Studio,
//                     llama.cpp server, ou serveur local de Google AI Edge Gallery).
//  - "local_intent" = intégration native Android on-device via plugin Capacitor
//                     (MediaPipe/LiteRT), sans Google AI Edge Gallery externe.
// "custom" = serveur personnalisé / self-hosted (Ollama, vLLM, LocalAI…) :
//             API compatible OpenAI, URL de base saisie par l'utilisateur,
//             clé (Bearer) FACULTATIVE.
export type ApiType = "gemini" | "openai" | "local" | "local_intent" | "custom";

/** true si le fournisseur parle le protocole OpenAI (chat/completions + /models). */
export function isOpenAiCompatible(t: ApiType): boolean {
  return t === "openai" || t === "local" || t === "custom";
}

/** true si le fournisseur peut fonctionner sans clé API (local ou serveur perso ouvert). */
export function isKeyOptional(t: ApiType): boolean {
  return t === "local" || t === "local_intent" || t === "custom";
}

/** true si le fournisseur expose une URL de base personnalisable par l'utilisateur. */
export function isCustomServer(t: ApiType): boolean {
  return t === "custom";
}

/** true si le type de fournisseur correspond à une IA locale (sur l'appareil, sans clé). */
export function isLocalApiType(t: ApiType): boolean {
  return t === "local" || t === "local_intent";
}

export interface ActiveProviderConfig {
  providerId: string;
  name: string;
  apiType: ApiType;
  baseUrl: string;
  modelsEndpoint: string;
  model: string | null;
  apiKey: string | null;
  customHeaders?: Record<string, string>;
}

/** Charge l'accès IA de l'utilisateur depuis la base et met à jour le cache local. */
export async function loadAiAccess(userId: string): Promise<void> {
  try {
    const { data: profile } = await supabase
      .from("profiles")
      .select("lovable_ai_enabled, selected_ai_provider_id, selected_ai_model, routing_config")
      .eq("user_id", userId)
      .maybeSingle();

    // Une IA est utilisable dès qu'une clé perso existe (quel que soit le
    // fournisseur « sélectionné ») ou que le mode hybride local est activé.
    const { data: anyKeys } = await supabase
      .from("user_provider_keys")
      .select("provider_id")
      .eq("user_id", userId)
      .not("api_key", "is", null)
      .limit(1);
    const hybridOn = !!(profile as any)?.routing_config?.hybrid;
    localStorage.setItem(LS_ANY_READY, (anyKeys && anyKeys.length > 0) || hybridOn ? "true" : "false");

    localStorage.setItem(LS_LOVABLE, (profile as any)?.lovable_ai_enabled ? "true" : "false");

    const providerId = (profile as any)?.selected_ai_provider_id as string | null;
    if (!providerId) {
      localStorage.removeItem(LS_PROVIDER);
      return;
    }

    const [{ data: provider }, { data: keyRow }] = await Promise.all([
      supabase
        .from("ai_providers")
        .select("id, name, api_type, base_url, models_endpoint")
        .eq("id", providerId)
        .maybeSingle(),
      supabase
        .from("user_provider_keys")
        .select("api_key, base_url, custom_headers")
        .eq("user_id", userId)
        .eq("provider_id", providerId)
        .maybeSingle(),
    ]);

    if (!provider) {
      localStorage.removeItem(LS_PROVIDER);
      return;
    }

    const config: ActiveProviderConfig = {
      providerId: (provider as any).id,
      name: (provider as any).name,
      apiType: ((provider as any).api_type as ApiType) ?? "gemini",
      baseUrl: ((keyRow as any)?.base_url as string) || (provider as any).base_url,
      modelsEndpoint: (provider as any).models_endpoint,
      model: ((profile as any)?.selected_ai_model as string) ?? null,
      apiKey: ((keyRow as any)?.api_key as string) ?? null,
      customHeaders: (keyRow as any)?.custom_headers ?? {},
    };
    localStorage.setItem(LS_PROVIDER, JSON.stringify(config));
  } catch (e) {
    console.warn("loadAiAccess error", e);
  }
}

/** true si l'utilisateur peut utiliser les edge functions IA de Lovable. */
export function isLovableAiEnabled(): boolean {
  return localStorage.getItem(LS_LOVABLE) === "true";
}

/** Configuration du fournisseur d'IA sélectionné (cache local). */
export function getActiveProviderConfig(): ActiveProviderConfig | null {
  const raw = localStorage.getItem(LS_PROVIDER);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as ActiveProviderConfig;
  } catch {
    return null;
  }
}

export function clearAiAccessCache(): void {
  localStorage.removeItem(LS_LOVABLE);
  localStorage.removeItem(LS_PROVIDER);
  localStorage.removeItem(LS_ANY_READY);
}

/**
 * true si une IA est réellement utilisable : soit l'IA de l'application est
 * activée, soit un fournisseur perso avec une clé est sélectionné.
 */
export function isAiConfigured(): boolean {
  if (isLovableAiEnabled()) return true;
  if (localStorage.getItem(LS_ANY_READY) === "true") return true;
  const cfg = getActiveProviderConfig();
  return !!(cfg && (cfg.apiKey || isKeyOptional(cfg.apiType)));
}

