import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fetchSocialFreshness } from "@/features/social/data";
import { SocialFreshnessIndicator } from "@/features/social/social-freshness-indicator";

vi.mock("@/features/social/data", () => ({
  fetchSocialFreshness: vi.fn(),
}));

describe("SocialFreshnessIndicator", () => {
  beforeEach(() => {
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      value: "visible",
    });
    vi.mocked(fetchSocialFreshness).mockResolvedValue({
      schemaVersion: "1",
      freshness: {
        serverNow: "2026-08-22T15:45:21.000Z",
        nextExpectedRefreshAt: "2026-08-22T15:46:00.000Z",
        leaderboardRefreshedAt: "2026-08-22T15:44:05.000Z",
        challengesRefreshedAt: "2026-08-22T15:44:35.000Z",
      },
    });
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    vi.useRealTimers();
    window.history.replaceState({}, "", "/");
  });

  it("renders freshness summary after loading", async () => {
    render(<SocialFreshnessIndicator refreshToken={0} />);

    await waitFor(() => {
      expect(screen.getByTestId("social-freshness-indicator")).toHaveTextContent("Live");
    });
    expect(screen.getByTestId("social-freshness-indicator")).not.toHaveTextContent(
      "standings + challenges"
    );
    expect(screen.getByTestId("social-freshness-indicator")).toHaveAttribute(
      "title",
      expect.stringMatching(/Refreshes every minute · next in \d+s/)
    );
    expect(screen.getByTestId("social-freshness-status-dot")).toHaveClass(
      "bg-primary"
    );
  });

  it("requests refresh only when server freshness timestamps advance", async () => {
    vi.mocked(fetchSocialFreshness)
      .mockResolvedValueOnce({
        schemaVersion: "1",
        freshness: {
          serverNow: "2026-08-22T15:46:00.000Z",
          nextExpectedRefreshAt: "2026-08-22T15:46:00.000Z",
          leaderboardRefreshedAt: "2026-08-22T15:44:05.000Z",
          challengesRefreshedAt: "2026-08-22T15:44:35.000Z",
        },
      })
      .mockResolvedValueOnce({
        schemaVersion: "1",
        freshness: {
          serverNow: "2026-08-22T15:46:00.000Z",
          nextExpectedRefreshAt: "2026-08-22T15:47:00.000Z",
          leaderboardRefreshedAt: "2026-08-22T15:45:05.000Z",
          challengesRefreshedAt: "2026-08-22T15:45:35.000Z",
        },
      });
    const onRefreshRequested = vi.fn();

    render(
      <SocialFreshnessIndicator
        refreshToken={0}
        onRefreshRequested={onRefreshRequested}
      />
    );
    await waitFor(() => {
      expect(fetchSocialFreshness).toHaveBeenCalledTimes(2);
    });
    await waitFor(() => {
      expect(onRefreshRequested).toHaveBeenCalledTimes(1);
    });
  });

  it("skips onRefreshRequested when timestamps have not changed", async () => {
    vi.mocked(fetchSocialFreshness)
      .mockResolvedValueOnce({
        schemaVersion: "1",
        freshness: {
          serverNow: "2026-08-22T15:46:00.000Z",
          nextExpectedRefreshAt: "2026-08-22T15:46:00.000Z",
          leaderboardRefreshedAt: "2026-08-22T15:44:05.000Z",
          challengesRefreshedAt: "2026-08-22T15:44:35.000Z",
        },
      })
      .mockResolvedValueOnce({
        schemaVersion: "1",
        freshness: {
          serverNow: "2026-08-22T15:46:00.000Z",
          nextExpectedRefreshAt: "2026-08-22T15:47:00.000Z",
          leaderboardRefreshedAt: "2026-08-22T15:44:05.000Z",
          challengesRefreshedAt: "2026-08-22T15:44:35.000Z",
        },
      });
    const onRefreshRequested = vi.fn();

    render(
      <SocialFreshnessIndicator
        refreshToken={0}
        onRefreshRequested={onRefreshRequested}
      />
    );
    await waitFor(() => {
      expect(fetchSocialFreshness).toHaveBeenCalledTimes(2);
    });
    expect(onRefreshRequested).not.toHaveBeenCalled();
  });

  it("re-fetches freshness when refreshToken changes", async () => {
    const { rerender } = render(<SocialFreshnessIndicator refreshToken={0} />);

    await waitFor(() => {
      expect(fetchSocialFreshness).toHaveBeenCalledTimes(1);
    });

    rerender(<SocialFreshnessIndicator refreshToken={1} />);
    await waitFor(() => {
      expect(fetchSocialFreshness).toHaveBeenCalledTimes(2);
    });
  });

  it("shows a red status dot when freshness fetch fails", async () => {
    vi.mocked(fetchSocialFreshness).mockRejectedValueOnce(
      new Error("Freshness endpoint unavailable")
    );

    render(<SocialFreshnessIndicator refreshToken={0} />);

    await waitFor(() => {
      expect(screen.getByTestId("social-freshness-indicator")).toHaveTextContent(
        "Freshness details are temporarily unavailable."
      );
    });
    expect(screen.getByTestId("social-freshness-status-dot")).toHaveClass(
      "bg-destructive"
    );
  });

  it("stays hidden on the demo sandbox path", () => {
    window.history.replaceState({}, "", "/demo/social?tab=challenges");
    render(<SocialFreshnessIndicator refreshToken={0} />);
    expect(screen.queryByTestId("social-freshness-indicator")).toBeNull();
    expect(fetchSocialFreshness).not.toHaveBeenCalled();
  });
});
