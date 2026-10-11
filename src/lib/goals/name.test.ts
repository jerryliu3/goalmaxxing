import { describe, expect, it } from "vitest";
import {
  GOAL_NAME_TOO_LONG_MESSAGE,
  goalNameLength,
  goalNameSchema,
  goalNameValidationError,
  truncateGoalName,
} from "@cadence/shared/goals/name";

describe("goal name form validation", () => {
  it("accepts 80 trimmed characters and blocks 81", () => {
    expect(goalNameValidationError(`  ${"a".repeat(80)}  `)).toBeNull();
    expect(goalNameValidationError("a".repeat(81))).toBe(GOAL_NAME_TOO_LONG_MESSAGE);
    expect(goalNameValidationError("   ")).toBe("Title is required.");
  });

  it("counts Unicode characters, not UTF-16 units", () => {
    expect(goalNameLength("🌱".repeat(80))).toBe(80);
    expect(goalNameValidationError("🌱".repeat(80))).toBeNull();
    expect(goalNameValidationError("🌱".repeat(81))).toBe(GOAL_NAME_TOO_LONG_MESSAGE);
  });

  it("keeps an unchanged existing long name valid but blocks an overlong rename", () => {
    const existing = "a".repeat(211);
    expect(goalNameValidationError(existing, existing)).toBeNull();
    expect(goalNameValidationError("b".repeat(81), existing)).toBe(GOAL_NAME_TOO_LONG_MESSAGE);
    expect(goalNameValidationError("Read more", existing)).toBeNull();
  });
});

describe("goal name truncation at server and AI boundaries", () => {
  it("cuts overlong names to 80 characters instead of rejecting them", () => {
    expect(goalNameSchema.parse("a".repeat(211))).toBe("a".repeat(80));
    expect(goalNameSchema.parse(`  ${"a".repeat(80)}  `)).toBe("a".repeat(80));
    expect(goalNameSchema.safeParse("   ").success).toBe(false);
  });

  it("never splits an emoji and drops whitespace left at the cut", () => {
    expect(truncateGoalName("🌱".repeat(81))).toBe("🌱".repeat(80));
    expect(truncateGoalName(`${"a".repeat(79)} tail`)).toBe("a".repeat(79));
  });
});
