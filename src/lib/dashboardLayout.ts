export const DASHBOARD_WIDGETS = [
  "cycling", "summary", "input", "budget", "sleep", "water", "today", "intakes", "health", "favorites", "history",
] as const;
export const EVOLUTION_WIDGETS = ["evo_calories", "evo_macros", "evo_micros", "evo_custom", "evo_body", "evo_sleep", "evo_biofeedback"] as const;
export const AI_ADMIN_WIDGETS = ["admin_options", "admin_providers", "admin_laya", "admin_vlm", "admin_cascade", "admin_users"] as const;
export type LayoutSurface = "dashboard" | "evolution" | "ai_admin";
export type DashboardWidgetId = typeof DASHBOARD_WIDGETS[number] | typeof EVOLUTION_WIDGETS[number] | typeof AI_ADMIN_WIDGETS[number];
const widgetsFor = (surface: LayoutSurface): readonly DashboardWidgetId[] => surface === "ai_admin" ? AI_ADMIN_WIDGETS : surface === "evolution" ? EVOLUTION_WIDGETS : DASHBOARD_WIDGETS;
export interface WidgetLayout { id: DashboardWidgetId; half: boolean; hidden: boolean; folder?: string }
export const canUseHalfWidth = (id: DashboardWidgetId) => id === "budget" || id === "water";
export const canHideWidget = (id: DashboardWidgetId) => id !== "input";
export const defaultDashboardLayout = (surface: LayoutSurface = "dashboard"): WidgetLayout[] => widgetsFor(surface).map(id => ({
  id, half: canUseHalfWidth(id), hidden: false,
}));
export function normalizeDashboardLayout(value: unknown, surface: LayoutSurface = "dashboard"): WidgetLayout[] {
  if (!Array.isArray(value)) return defaultDashboardLayout(surface);
  const result: WidgetLayout[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object" || !widgetsFor(surface).includes(item.id) || result.some(w => w.id === item.id)) continue;
    const id = item.id as DashboardWidgetId;
    result.push({ id, half: canUseHalfWidth(id) && item.half === true, hidden: canHideWidget(id) && item.hidden === true, ...(typeof item.folder === "string" && item.folder.trim() ? { folder: item.folder.trim().slice(0, 40) } : {}) });
  }
  // A card added by an update joins its default neighbour rather than the bottom of a saved layout.
  defaultDashboardLayout(surface).forEach((w, i, all) => {
    if (result.some(r => r.id === w.id)) return;
    let at = result.findIndex(r => r.id === all[i - 1]?.id);
    if (at < 0) { result.push(w); return; }
    const folder = result[at].folder;
    while (folder && result[at + 1]?.folder === folder) at++;
    result.splice(at + 1, 0, w);
  });
  return result;
}
export function reorderDashboardLayout(layout: WidgetLayout[], active: string, over: string): WidgetLayout[] {
  const from = layout.findIndex(w => w.id === active);
  const to = layout.findIndex(w => w.id === over);
  if (from < 0 || to < 0 || from === to) return layout;
  const next = [...layout];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}
export const dashboardLayoutKey = (userId: string, surface: LayoutSurface = "dashboard") => surface === "dashboard" ? `nutriscan:dashboard-layout:v1:${userId}` : `nutriscan:${surface}-layout:v1:${userId}`;
export function loadDashboardLayout(userId: string, surface: LayoutSurface = "dashboard"): WidgetLayout[] {
  try { return normalizeDashboardLayout(JSON.parse(localStorage.getItem(dashboardLayoutKey(userId, surface)) || "null"), surface); }
  catch { return defaultDashboardLayout(surface); }
}
export function saveDashboardLayout(userId: string, layout: WidgetLayout[], surface: LayoutSurface = "dashboard"): boolean {
  try { localStorage.setItem(dashboardLayoutKey(userId, surface), JSON.stringify(layout)); return true; }
  catch { return false; }
}
/** Joins a card to the folder of the card just before it (creating one if needed). */
export function groupWithPrevious(layout: WidgetLayout[], id: string): WidgetLayout[] {
  const i = layout.findIndex(w => w.id === id);
  if (i < 1) return layout;
  const used = new Set(layout.map(w => w.folder).filter(Boolean));
  let n = 1; while (used.has(`Dossier ${n}`)) n++;
  const folder = layout[i - 1].folder ?? `Dossier ${n}`;
  return layout.map((w, j) => j === i || j === i - 1 ? { ...w, folder } : w);
}
export const ungroupWidget = (layout: WidgetLayout[], id: string): WidgetLayout[] =>
  layout.map(w => w.id === id ? { id: w.id, half: w.half, hidden: w.hidden } : w);
export function renameFolder(layout: WidgetLayout[], from: string, to: string): WidgetLayout[] {
  const name = to.trim().slice(0, 40);
  return name ? layout.map(w => w.folder === from ? { ...w, folder: name } : w) : layout;
}
/** Consecutive cards sharing a folder render together; others stay standalone. */
export function segmentLayout(layout: WidgetLayout[]): Array<{ folder?: string; items: WidgetLayout[] }> {
  const out: Array<{ folder?: string; items: WidgetLayout[] }> = [];
  for (const w of layout) {
    const last = out[out.length - 1];
    if (w.folder && last?.folder === w.folder) last.items.push(w);
    else out.push({ folder: w.folder, items: [w] });
  }
  return out;
}
