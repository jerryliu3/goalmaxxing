import { describe, expect, it } from "vitest";
import { categoryInk, categorySegments } from "@/features/ux-mobile/kit/color";

describe("categorySegments", () => {
  it("keeps palette order and drops empty categories", () => {
    expect(categorySegments({ personal: 2, health: 1, career: 0 })).toEqual([
      { key: "health", value: 1, color: categoryInk("health") },
      { key: "personal", value: 2, color: categoryInk("personal") },
    ]);
  });
});
