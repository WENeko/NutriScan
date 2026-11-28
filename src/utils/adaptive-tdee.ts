/**
 * TDEE adaptatif : métabolisme constaté à partir des pesées et des repas réels.
 * Indépendant du rythme de pesée : régression linéaire poids/temps en kg/jour.
 * Fonction pure — aucune valeur absente n'est inventée.
 */
export interface WeighIn { date: string; weightKg: number }
export interface DailyIntake { date: string; kcal: number }

export const KCAL_PER_KG = 7700;
export const MIN_SPAN_DAYS = 21;
export const MIN_WEIGHINS = 4;
export const MIN_INTAKE_COVERAGE = 0.7;
export const WINDOW_DAYS = 42;

export type AdaptiveTdeeResult =
  | { status: "insufficient"; weighIns: number; spanDays: number; coverage: number; missing: string[] }
  | { status: "ok"; tdee: number; slopeKgPerWeek: number; avgIntake: number; weighIns: number; spanDays: number; coverage: number; r2: number; confidence: "high" | "consolidating" };

const dayNum = (d: string) => Math.round(Date.parse(d.slice(0, 10) + "T00:00:00Z") / 86400000);

export function computeAdaptiveTdee(weighIns: WeighIn[], intakes: DailyIntake[], today: string): AdaptiveTdeeResult {
  const end = dayNum(today);
  const start = end - WINDOW_DAYS;
  // Une pesée par jour (dernière valeur du jour), dans la fenêtre.
  const byDay = new Map<number, number>();
  for (const w of weighIns) {
    const d = dayNum(w.date);
    if (d >= start && d <= end && Number.isFinite(w.weightKg) && w.weightKg > 0) byDay.set(d, w.weightKg);
  }
  const pts = [...byDay.entries()].sort((a, b) => a[0] - b[0]);
  const spanDays = pts.length ? pts[pts.length - 1][0] - pts[0][0] : 0;

  const intakeDays = new Map<number, number>();
  for (const i of intakes) {
    const d = dayNum(i.date);
    if (Number.isFinite(i.kcal) && i.kcal > 0) intakeDays.set(d, (intakeDays.get(d) ?? 0) + i.kcal);
  }
  let logged = 0, sum = 0;
  if (pts.length) {
    for (let d = pts[0][0]; d < pts[pts.length - 1][0]; d++) {
      const k = intakeDays.get(d);
      if (k !== undefined) { logged++; sum += k; }
    }
  }
  const coverage = spanDays > 0 ? logged / spanDays : 0;

  const missing: string[] = [];
  if (pts.length < MIN_WEIGHINS) missing.push(`${MIN_WEIGHINS - pts.length} pesée(s)`);
  if (spanDays < MIN_SPAN_DAYS) missing.push(`${MIN_SPAN_DAYS - spanDays} jour(s) de suivi`);
  if (coverage < MIN_INTAKE_COVERAGE) missing.push("repas saisis sur 70 % des jours");
  if (missing.length) return { status: "insufficient", weighIns: pts.length, spanDays, coverage, missing };

  const n = pts.length;
  const mx = pts.reduce((s, p) => s + p[0], 0) / n;
  const my = pts.reduce((s, p) => s + p[1], 0) / n;
  let sxy = 0, sxx = 0, syy = 0;
  for (const [x, y] of pts) { sxy += (x - mx) * (y - my); sxx += (x - mx) ** 2; syy += (y - my) ** 2; }
  const slope = sxy / sxx; // kg/jour
  const r2 = syy > 0 ? (sxy * sxy) / (sxx * syy) : 1;
  const avgIntake = sum / logged;
  const tdee = Math.round(avgIntake - slope * KCAL_PER_KG);
  // Pente quasi nulle = maintien net, fiable même si R² faible.
  const flat = Math.abs(slope * 7) < 0.1;
  return {
    status: "ok", tdee, slopeKgPerWeek: Math.round(slope * 7 * 100) / 100, avgIntake: Math.round(avgIntake),
    weighIns: n, spanDays, coverage, r2: Math.round(r2 * 100) / 100,
    confidence: flat || r2 >= 0.5 ? "high" : "consolidating",
  };
}
