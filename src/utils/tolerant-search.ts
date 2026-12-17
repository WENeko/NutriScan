/** Accent/case/spacing-insensitive search; every partial term may match anywhere. */
export function normalizeSearch(value: string): string {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/œ/g, "oe").replace(/æ/g, "ae").replace(/[^a-z0-9]+/g, " ").trim();
}

export function matchesSearch(value: string, query: string): boolean {
  const text = normalizeSearch(value);
  const terms = normalizeSearch(query).split(/\s+/).filter(Boolean);
  return terms.every((term) => text.includes(term)) ||
    text.replace(/\s/g, "").includes(terms.join(""));
}