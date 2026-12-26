export interface ProviderRow { api_type: string; base_url: string; models_endpoint: string | null }

const joinUrl = (base: string, path: string) => `${base.replace(/\/+$/, "")}/${path.replace(/^\/+/, "")}`;

function publicHttps(value: unknown): URL | null {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase();
    const literal = host.startsWith("[") || /^[\d.]+$/.test(host);
    if (url.protocol !== "https:" || url.username || url.password || url.port || literal || !host.includes(".") ||
        /\.(local|internal|localhost)\.?$/.test(host)) return null;
    return url;
  } catch { return null; }
}

/** The request only selects a provider registered by an admin; the URL is built from that record. */
export function resolveProviderTarget(requestedBaseUrl: unknown, providers: ProviderRow[]) {
  const requested = publicHttps(requestedBaseUrl);
  if (!requested) return null;
  const provider = providers.find((p) => publicHttps(p.base_url)?.origin === requested.origin);
  if (!provider) return null;
  const host = requested.hostname.toLowerCase();
  const endpoint = provider.models_endpoint ?? "";
  if (provider.api_type === "gemini") {
    return { apiType: "gemini", host, isGitHubModels: false, url: joinUrl(provider.base_url, /\/models\b/.test(endpoint) ? endpoint : "/v1beta/models") };
  }
  // GitHub Models : l'ancien hôte Azure est hors service et le catalogue vit hors du préfixe /inference.
  const isGitHubModels = host === "models.github.ai" || host === "models.inference.ai.azure.com";
  return {
    apiType: "openai", host, isGitHubModels,
    url: isGitHubModels ? "https://models.github.ai/catalog/models" : joinUrl(provider.base_url, /models\s*$/.test(endpoint) ? endpoint : "/models"),
  };
}
