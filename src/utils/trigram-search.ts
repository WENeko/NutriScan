import { normalizeSearch } from "@/utils/tolerant-search";

export const SOURCE_WEIGHTS: Record<string, number> = {
  ciqual: 1.25,
  fsvo: 1.2,
  usda: 1.15,
  cnf: 1.1,
  off: 1.0,
  tfda: 0.95,
  dsld: 0.75,
};

export function getTrigrams(str: string): Set<string> {
  const s = "  " + normalizeSearch(str) + " ";
  const trigrams = new Set<string>();
  for (let i = 0; i <= s.length - 3; i++) {
    trigrams.add(s.slice(i, i + 3));
  }
  return trigrams;
}

export function trigramSimilarity(a: string, b: string): number {
  const triA = getTrigrams(a);
  const triB = getTrigrams(b);
  if (triA.size === 0 || triB.size === 0) return 0;
  let matches = 0;
  for (const t of triA) {
    if (triB.has(t)) matches++;
  }
  return (2 * matches) / (triA.size + triB.size);
}

export function scoreCatalogMatch(
  query: string,
  candidate: { name: string; source: string }
): number {
  const normQuery = normalizeSearch(query);
  const normName = normalizeSearch(candidate.name);
  if (!normQuery || !normName) return 0;

  const sim = trigramSimilarity(normQuery, normName);
  let bonus = 0;
  if (normName.startsWith(normQuery)) {
    bonus += 0.3;
  } else if (normName.split(" ").some((w) => w.startsWith(normQuery))) {
    bonus += 0.15;
  }
  const lengthRatio = Math.min(1, normQuery.length / Math.max(1, normName.length));
  bonus += lengthRatio * 0.1;

  const weight = SOURCE_WEIGHTS[candidate.source.toLowerCase()] ?? 1.0;
  return (sim + bonus) * weight;
}
