/** Shared by the browser and model catalogue proxy; never log header values. */
export function parseProviderHeaders(value: unknown): Record<string, string> {
  const raw = typeof value === "string" ? JSON.parse(value.trim() || "{}") : value ?? {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("Les en-têtes doivent être un objet JSON.");
  const result: Record<string, string> = {};
  if (Object.keys(raw).length > 30) throw new Error("Trop d’en-têtes.");
  for (const [name, content] of Object.entries(raw)) {
    if (!/^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/.test(name) || /^(host|cookie|set-cookie|content-length|connection|origin|referer|proxy-.*|sec-.*)$/i.test(name))
      throw new Error("Nom d’en-tête non autorisé.");
    if (typeof content !== "string" || /[\r\n\0]/.test(content) || content.length > 8192) throw new Error("Valeur d’en-tête invalide.");
    result[name.toLowerCase()] = content;
  }
  return result;
}

export function mergeProviderHeaders(defaults: Record<string, string>, custom?: unknown): Record<string, string> {
  return { ...Object.fromEntries(Object.entries(defaults).map(([k, v]) => [k.toLowerCase(), v])), ...parseProviderHeaders(custom) };
}