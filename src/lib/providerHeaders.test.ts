import { describe, expect, it } from "vitest";
import { mergeProviderHeaders, parseProviderHeaders } from "../../supabase/functions/_shared/provider-headers";

describe("personal provider headers", () => {
  it("accepts optional JSON and preserves string values", () => {
    expect(parseProviderHeaders('{"X-GitHub-Api-Version":"2022-11-28"}')).toEqual({ "x-github-api-version": "2022-11-28" });
    expect(parseProviderHeaders("")).toEqual({});
  });
  it("overrides defaults case-insensitively without duplicate auth", () => {
    expect(mergeProviderHeaders({ Authorization: "Bearer fake", "Content-Type": "application/json" }, { authorization: "custom-test" })).toEqual({ authorization: "custom-test", "content-type": "application/json" });
  });
  it("rejects non-object JSON and non-string values", () => {
    for (const raw of ["[]", "null", '{"x-test":123}', "invalid"]) expect(() => parseProviderHeaders(raw)).toThrow();
  });
  it("rejects transport headers and header injection", () => {
    for (const raw of [{ Host: "elsewhere" }, { Cookie: "test" }, { "X-Test": "ok\r\nInjected: value" }, { "bad name": "test" }]) expect(() => parseProviderHeaders(raw)).toThrow();
  });
});