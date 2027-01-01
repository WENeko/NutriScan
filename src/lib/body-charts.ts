import { Preferences } from "@capacitor/preferences";
export type BodyChartKey = "weight" | "bodyFat" | "muscleMass";
export interface BodyChartConfig { key: BodyChartKey; color: string; chart_type: "line" | "bar"; hidden: boolean; show_dots: boolean; show_target: boolean }
export const BODY_METRICS = [
  { key: "weight" as const, title: "Poids", unit: "kg", padding: 2, color: "hsl(var(--primary))" },
  { key: "bodyFat" as const, title: "Masse Grasse", unit: "%", padding: 1, color: "#F43F5E" },
  { key: "muscleMass" as const, title: "Masse Musculaire", unit: "kg", padding: 1, color: "#3B82F6" },
];
export const defaultBodyCharts = (): BodyChartConfig[] => BODY_METRICS.map(m => ({ key: m.key, color: m.color, chart_type: "line", hidden: false, show_dots: true, show_target: true }));
export function normalizeBodyCharts(value: unknown): BodyChartConfig[] {
  const defaults = defaultBodyCharts();
  if (!Array.isArray(value)) return defaults;
  const result: BodyChartConfig[] = [];
  for (const item of value) {
    const base = defaults.find(d => d.key === item?.key);
    if (!base || result.some(d => d.key === base.key)) continue;
    result.push({ ...base, color: typeof item.color === "string" && (/^#[0-9a-f]{6}$/i.test(item.color) || item.color === "hsl(var(--primary))") ? item.color : base.color, chart_type: item.chart_type === "bar" ? "bar" : "line", hidden: item.hidden === true, show_dots: item.show_dots !== false, show_target: item.show_target !== false });
  }
  return [...result, ...defaults.filter(d => !result.some(r => r.key === d.key))];
}
export const bodyChartsKey = (userId: string) => `nutriscan:body-charts:v1:${userId}`;
export async function loadBodyCharts(userId: string) {
  const { value } = await Preferences.get({ key: bodyChartsKey(userId) });
  try { return normalizeBodyCharts(JSON.parse(value || "null")); } catch { return defaultBodyCharts(); }
}
export async function saveBodyCharts(userId: string, charts: BodyChartConfig[]) {
  await Preferences.set({ key: bodyChartsKey(userId), value: JSON.stringify(normalizeBodyCharts(charts)) });
}
