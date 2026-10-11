import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { toast } from "sonner";
import { plannerNotice } from "@/features/planner/planner-notice";

vi.mock("sonner", () => ({
  toast: {
    error: vi.fn(),
    success: vi.fn(),
    warning: vi.fn(),
    dismiss: vi.fn(),
  },
}));

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
});

afterEach(() => {
  plannerNotice.dismiss();
  vi.useRealTimers();
});

describe("planner feedback lifetime", () => {
  it("replaces staged, rejected and saved notices using one ID", () => {
    plannerNotice.success("Move staged");
    plannerNotice.error("Move blocked");
    plannerNotice.success("Plan saved");
    const calls = [
      ...vi.mocked(toast.success).mock.calls,
      ...vi.mocked(toast.error).mock.calls,
    ];
    for (const call of calls) {
      expect(call[1]).toEqual({
        id: "planner-feedback",
        duration: Infinity,
        closeButton: true,
      });
    }
  });

  it("expires after four seconds even when Sonner's own timer is paused", () => {
    plannerNotice.error("Move blocked");
    vi.advanceTimersByTime(3999);
    expect(toast.dismiss).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(toast.dismiss).toHaveBeenCalledWith("planner-feedback");
  });

  it("gives a replacement a fresh lifetime and cancels expiry on leaving", () => {
    plannerNotice.success("Move staged");
    vi.advanceTimersByTime(3000);
    plannerNotice.error("Move blocked");
    vi.advanceTimersByTime(1000);
    expect(toast.dismiss).not.toHaveBeenCalled();
    plannerNotice.dismiss();
    vi.advanceTimersByTime(10000);
    expect(toast.dismiss).toHaveBeenCalledTimes(1);
  });
});
