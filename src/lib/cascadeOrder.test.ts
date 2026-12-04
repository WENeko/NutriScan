import { expect, it } from "vitest";
import { reorderCascade } from "./cascadeOrder";

it("moves a model to the dropped position without altering other priorities or identities", () => {
  const steps = [{ type: "byok", providerId: "one", model: "a" }, { type: "hybrid" }, { type: "byok", providerId: "two", model: "b" }];
  expect(reorderCascade(steps, 2, 0)).toEqual([steps[2], steps[0], steps[1]]);
  expect(steps[0].model).toBe("a");
  expect(reorderCascade(steps, -1, 0)).toBe(steps);
});