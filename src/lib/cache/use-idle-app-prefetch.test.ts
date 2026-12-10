import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  prefetch: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    back: vi.fn(),
    forward: vi.fn(),
    refresh: vi.fn(),
    prefetch: mocks.prefetch,
    push: vi.fn(),
    replace: vi.fn(),
  }),
}));

vi.mock("@/features/planner/calendar-page-shell", () => ({
  CalendarPageShell: () => null,
}));
vi.mock("@/features/growth/growth-page", () => ({
  GrowthPage: () => null,
}));
vi.mock("@/features/social/social-surface", () => ({
  SocialSurface: () => null,
}));
vi.mock("@/features/goals/goals-destination", () => ({
  GoalsDestination: () => null,
}));

import { useIdleAppPrefetch } from "@/lib/cache/use-idle-app-prefetch";

describe("useIdleAppPrefetch", () => {
  beforeEach(() => {
    mocks.prefetch.mockReset();
  });

  it("prefetches tab routes and JS bundles without warming unvisited tab APIs", async () => {
    renderHook(() =>
      useIdleAppPrefetch({
        userId: "user-1",
        partnerId: null,
      })
    );

    expect(mocks.prefetch).toHaveBeenCalledWith("/growth");
    expect(mocks.prefetch).toHaveBeenCalledWith("/goals");
    expect(mocks.prefetch).toHaveBeenCalledWith("/social");
    expect(mocks.prefetch).toHaveBeenCalledWith("/calendar?view=day");

    await Promise.all([
      import("@/features/planner/calendar-page-shell"),
      import("@/features/growth/growth-page"),
      import("@/features/social/social-surface"),
      import("@/features/goals/goals-destination"),
    ]);
  });
});
