import { describe, expect, it } from "vitest";
import { isKeyFormatValid, getCatalogEntry } from "./providerCatalog";

describe("provider key format hints", () => {
  it("recognizes both Gemini formats without changing the key", () => {
    for (const key of ["AIza" + "a".repeat(35), "AQ.Ab" + "a_-.".repeat(20)]) expect(isKeyFormatValid("https://generativelanguage.googleapis.com", key)).toBe(true);
    expect(isKeyFormatValid("https://generativelanguage.googleapis.com", "wrong-prefix")).toBe(false);
  });
  it.each([
    ["https://api.groq.com", "gsk_" + "a".repeat(35)],
    ["https://openrouter.ai", "sk-or-v1-" + "a".repeat(64)],
    ["https://models.github.ai", "github_pat_" + "a_".repeat(30)],
    ["https://models.github.ai", "ghp_" + "a".repeat(36)],
    ["https://api.openai.com", "sk-proj-" + "a_-".repeat(50)],
    ["https://api.deepseek.com", "sk-" + "a".repeat(32)],
    ["https://api.mistral.ai", "a".repeat(32)],
    ["https://api.moonshot.ai", "sk-" + "a".repeat(48)],
  ])("recognizes %s keys", (url, key) => expect(isKeyFormatValid(url, key)).toBe(true));
  it("recognizes both Kimi regions and does not invent a format for unknown providers", () => {
    expect(getCatalogEntry("https://api.moonshot.cn/v1")?.key).toBe("moonshot");
    expect(isKeyFormatValid("https://example.invalid", "test-key")).toBe(true);
  });
});