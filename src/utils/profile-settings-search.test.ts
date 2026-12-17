import { expect, it } from "vitest";
import { searchSettings } from "./profile-settings-search";

it("finds medication reminders without accents and with partial terms", () => {
  expect(searchSettings("medic gel")).toContainEqual(expect.objectContaining({ page: "settings", label: "Rappels de prises" }));
});
it("locates backup and health settings on their existing pages", () => {
  expect(searchSettings("restaur")).toContainEqual(expect.objectContaining({ label: "Sauvegarde de la base SQLite", page: "settings" }));
  expect(searchSettings("santeconn")).toContainEqual(expect.objectContaining({ page: "health", label: "Santé Connect & Sources de données" }));
});
it("does not invent results", () => expect(searchSettings("zzzzzz")).toEqual([]));