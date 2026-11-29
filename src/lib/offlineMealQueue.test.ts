import { describe, expect, it } from "vitest";
import { mealsForUser, type QueuedMeal } from "./offlineMealQueue";
import { normalizeWorkoutContext, type WorkoutContext } from "@/utils/metabolic-quality";

describe("offline meal ownership", () => {
  it.each<WorkoutContext>(["none", "pre_workout", "intra_workout", "post_workout"])(
    "preserves the canonical %s workout context when resuming",
    workoutContext => {
      const meal: QueuedMeal = {
        id: "pending", userId: "a", createdAt: 1, timestamp: "2026-11-28T22:44",
        text: "100 g de riz", scale: null, workoutContext, contextChosen: true,
      };
      const [resumed] = mealsForUser([meal], "a");
      expect(resumed.workoutContext).toBe(workoutContext);
      expect(normalizeWorkoutContext(resumed.workoutContext)).toBe(workoutContext);
      expect(resumed.contextChosen).toBe(true);
    },
  );
  it("isolates accounts and resumes oldest first without changing the original local date", () => {
    const row = (id: string, userId: string, createdAt: number): QueuedMeal => ({
      id, userId, createdAt, timestamp: "2026-11-28T22:44", text: "100 g de riz",
      scale: null, workoutContext: "none", contextChosen: false,
    });
    const result = mealsForUser([row("new", "a", 3), row("private", "b", 1), row("old", "a", 2)], "a");
    expect(result.map(r => r.id)).toEqual(["old", "new"]);
    expect(result[0].timestamp).toBe("2026-11-28T22:44");
    expect(mealsForUser(result, "b")).toEqual([]);
  });
});