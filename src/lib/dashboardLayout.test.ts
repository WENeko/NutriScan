import { beforeEach, describe, expect, it } from "vitest";
import { canUseHalfWidth, defaultDashboardLayout, loadDashboardLayout, normalizeDashboardLayout, reorderDashboardLayout, saveDashboardLayout } from "./dashboardLayout";

describe("dashboard layout", () => {
  beforeEach(() => localStorage.clear());
  it("keeps budget and water side by side by default", () => {
    expect(defaultDashboardLayout().filter(w => w.half).map(w => w.id)).toEqual(["budget", "water"]);
  });
  it("reorders without losing widgets or their settings", () => {
    const initial = defaultDashboardLayout();
    const moved = reorderDashboardLayout(initial, "water", "cycling");
    expect(moved[0]).toEqual({ id: "water", half: true, hidden: false });
    expect(new Set(moved.map(w => w.id)).size).toBe(11);
    expect(initial[0].id).toBe("cycling");
    expect(reorderDashboardLayout(initial, "unknown", "water")).toBe(initial);
  });
  it("saves order, width and visibility separately for each account", () => {
    const changed = reorderDashboardLayout(defaultDashboardLayout(), "water", "cycling").map(w => w.id === "water" ? { ...w, half: false, hidden: true } : w);
    expect(saveDashboardLayout("alice", changed)).toBe(true);
    expect(loadDashboardLayout("alice")).toEqual(changed);
    expect(loadDashboardLayout("bob")).toEqual(defaultDashboardLayout());
  });
  it("rejects obsolete and duplicate ids and restores missing modules", () => {
    const normalized = normalizeDashboardLayout([{ id: "water", half: true, hidden: true }, { id: "water" }, { id: "obsolete" }]);
    expect(normalized).toHaveLength(11);
    expect(normalized[0]).toEqual({ id: "water", half: true, hidden: true });
    expect(normalizeDashboardLayout("broken")).toEqual(defaultDashboardLayout());
  });
  it("keeps meal input accessible and wide modules readable", () => {
    expect(normalizeDashboardLayout([{ id: "input", half: true, hidden: true }])[0]).toEqual({ id: "input", half: false, hidden: false });
    expect(canUseHalfWidth("summary")).toBe(false);
  });
  it("restores the original layout after reset", () => {
    saveDashboardLayout("alice", reorderDashboardLayout(defaultDashboardLayout(), "health", "summary"));
    saveDashboardLayout("alice", defaultDashboardLayout());
    expect(loadDashboardLayout("alice")).toEqual(defaultDashboardLayout());
  });
});
describe("evolution layout", () => {
  it("isolates administration order and folders from other screens and accounts", () => {
    const layout = groupWithPrevious(reorderDashboardLayout(defaultDashboardLayout("ai_admin"), "admin_cascade", "admin_options"), "admin_options");
    saveDashboardLayout("alice", layout, "ai_admin");
    expect(loadDashboardLayout("alice", "ai_admin")).toEqual(layout);
    expect(loadDashboardLayout("bob", "ai_admin")[0].id).toBe("admin_options");
    expect(loadDashboardLayout("alice")[0].id).toBe("cycling");
  });
  it("keeps evolution modules separate from the dashboard", () => {
    expect(defaultDashboardLayout("evolution").map(w => w.id)).toEqual(["evo_calories", "evo_macros", "evo_micros", "evo_custom", "evo_body", "evo_sleep", "evo_biofeedback"]);
    expect(normalizeDashboardLayout([{ id: "water" }, { id: "evo_body", hidden: true }], "evolution")[0]).toEqual({ id: "evo_body", half: false, hidden: true });
  });
});

import { groupWithPrevious, ungroupWidget, renameFolder, segmentLayout } from "./dashboardLayout";
describe("folders", () => {
  it("groups, renames, segments and ungroups", () => {
    let l = groupWithPrevious(defaultDashboardLayout(), "input");
    expect(l[1].folder).toBe("Dossier 1"); expect(l[2].folder).toBe("Dossier 1");
    l = groupWithPrevious(l, "budget"); expect(l[3].folder).toBe("Dossier 1");
    l = renameFolder(l, "Dossier 1", "Matin");
    expect(segmentLayout(l)[1]).toMatchObject({ folder: "Matin" });
    expect(segmentLayout(l)[1].items).toHaveLength(3);
    l = ungroupWidget(l, "budget"); expect(l[3].folder).toBeUndefined();
    expect(normalizeDashboardLayout(JSON.parse(JSON.stringify(l)))[1].folder).toBe("Matin");
  });
  it("places a newly added card beside its default neighbour without splitting a folder", () => {
    const saved = defaultDashboardLayout().filter(w => w.id !== "sleep").map(w => w.id === "budget" || w.id === "water" ? { ...w, folder: "Suivi" } : w);
    expect(normalizeDashboardLayout(saved).map(w => w.id).slice(3, 7)).toEqual(["budget", "water", "sleep", "today"]);
  });
});
