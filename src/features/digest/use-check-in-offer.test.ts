import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useCheckInOffer } from "@/features/digest/use-check-in-offer";

const mocks = vi.hoisted(() => ({
  getJson: vi.fn(),
  postJson: vi.fn(),
}));

vi.mock("@/lib/api/client", () => ({
  getJson: mocks.getJson,
  postJson: mocks.postJson,
}));

vi.mock("@/features/onboarding/onboarding-progress-provider", () => ({
  useOnboardingProgress: () => ({ progress: { completed_at: "2026-01-01T00:00:00Z" } }),
}));

vi.mock("@/features/onboarding/onboarding-readiness", () => ({
  usePageOnboardingReady: () => true,
}));

describe("useCheckInOffer", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
    vi.setSystemTime(new Date("2026-12-10T10:00:00"));
    Object.defineProperty(document, "hidden", { configurable: true, value: false });
    mocks.getJson.mockResolvedValue({
      schemaVersion: "1",
      id: "11111111-1111-4111-8111-111111111111",
      kind: "daily",
      periodKey: "2026-12-10",
      localDate: "2026-12-10",
      factsDigest: "digest",
      historicalFacts: {
        recap: { label: "Yesterday", start: "2026-12-09", end: "2026-12-09", placed: 0, completed: 0, estimatedMinutes: 0, items: [] },
        ahead: { label: "Today", start: "2026-12-10", end: "2026-12-10", placed: 0, completed: 0, estimatedMinutes: 0, items: [] },
        recover: { count: 0, items: [] },
        unscheduled: { count: 0, titles: [] },
      },
      generatedAt: null,
      digestAutoShow: true,
      acknowledged: true,
      shouldAutoShow: false,
      facts: {
        recap: { label: "Yesterday", start: "2026-12-09", end: "2026-12-09", placed: 0, completed: 0, estimatedMinutes: 0, items: [] },
        ahead: { label: "Today", start: "2026-12-10", end: "2026-12-10", placed: 0, completed: 0, estimatedMinutes: 0, items: [] },
        recover: { count: 0, items: [] },
        unscheduled: { count: 0, titles: [] },
      },
      suggestions: null,
    });
    mocks.postJson.mockResolvedValue({ claimed: false });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  it("stops polling /api/digest on intervals and focus once today is settled until local date rolls over", async () => {
    renderHook(() => useCheckInOffer(true));

    await waitFor(() => expect(mocks.getJson).toHaveBeenCalledTimes(1));

    await act(async () => {
      vi.advanceTimersByTime(5 * 60 * 1000);
      window.dispatchEvent(new Event("focus"));
      window.dispatchEvent(new Event("online"));
    });
    expect(mocks.getJson).toHaveBeenCalledTimes(1);

    // Advance past local midnight to trigger next day's check.
    await act(async () => {
      vi.setSystemTime(new Date("2026-12-11T00:05:00"));
      vi.advanceTimersByTime(60 * 1000);
    });
    await waitFor(() => expect(mocks.getJson).toHaveBeenCalledTimes(2));
  });
});
