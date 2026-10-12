import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildGoal } from "@/lib/goals/goal-test-fixtures";
import { summary } from "./folio-test-fixtures";
import { GOALS_ARCHIVE_OPEN_KEY } from "./archived-goals";
import { GoalsCollectionPage } from "./goals-collection-page";

const navigation = vi.hoisted(() => ({ pathname: "/goals" }));
vi.mock("next/navigation", () => ({ usePathname: () => navigation.pathname, useSearchParams: () => new URLSearchParams() }));
const mocks = vi.hoisted(() => ({ push: vi.fn(), data: vi.fn(), tracker: vi.fn() }));
vi.mock("@/lib/navigation/use-app-router", () => ({ useAppRouter: () => ({ push: mocks.push }) }));
vi.mock("@/features/insights/use-insights-data", () => ({ useInsightsData: () => mocks.data() }));
vi.mock("@/components/layout/app-boot-ready", () => ({ useReportAppSurfaceReady: vi.fn() }));
vi.mock("@/features/insights/insights-tab", () => ({ InsightsTab: (props: unknown) => { mocks.tracker(props); return <section data-testid="progress-tracker">Progress tracker</section>; } }));
beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-10-08T12:00:00")); });
afterEach(() => { cleanup(); sessionStorage.removeItem(GOALS_ARCHIVE_OPEN_KEY); navigation.pathname = "/goals"; vi.clearAllMocks(); vi.useRealTimers(); });

/** Opens a book on the past-goals shelf and lands the cover flight. */
function openBook(name: string) {
  fireEvent.click(within(document.getElementById("past-goals")!).getByRole("button", { name }));
  const reader = screen.getByRole("dialog");
  const flight = reader.querySelector("[data-folio-flight]");
  if (flight) fireEvent(flight, new Event("webkitAnimationEnd", { bubbles: true }));
  return reader;
}

function loadCollection() {
  const goal = buildGoal({ title: "Write six chapters", target_basis: "lifetime", target_count: 6, reward_text: "A weekend away" });
  mocks.data.mockReturnValue({ loading: false, loadError: null, reload: vi.fn(), state: { userId: "user-1", asOfDate: "2026-10-08", goals: [goal], progress: { summaries: [summary(goal.id, { creditedUnitCount: 2, expectedUnitCount: 6, placementTerminal: false, lifecycle: "active", outcome: "in_progress" })] } } });
}

describe("goal library journey", () => {
  it("keeps a partner collection read-only", () => {
    loadCollection();
    render(<GoalsCollectionPage subjectUserId="partner-1" readOnly anchorSections={false} />);
    expect(screen.queryByRole("link", { name: "New Goal" })).toBeNull();
    expect(screen.queryByRole("button", { name: /See details/ })).toBeNull();
    expect(mocks.tracker).not.toHaveBeenCalled();
    expect(document.getElementById("goal-library")).toBeNull();
  });
  it("opens Current from Goals with live progress and reward text", () => {
    loadCollection();
    render(<GoalsCollectionPage />);
    expect(screen.getByRole("status")).toHaveTextContent("2 / 6 completions");
    expect(screen.getByText("A weekend away", { exact: false })).toBeInTheDocument();
    expect(document.querySelector(".tempo-card-surface")).toHaveAttribute("data-rotatable", "false");
    expect(document.querySelector(".tempo-card-surface")).toHaveAttribute("data-still", "true");
    expect(document.querySelector("[data-reassembly]")).toHaveAttribute("data-flat", "true");
    expect(document.querySelector("[data-ghost]")).not.toBeNull();
    expect(document.querySelector("[data-flat-shards]")).toHaveAttribute("data-piece-count", "2");
    expect(document.querySelectorAll("[data-reward-piece]")).toHaveLength(0);
    expect(document.querySelector("[data-card-solid]")).toBeNull();
    expect(screen.getAllByRole("article")).toHaveLength(2);
    const current = screen.getByRole("heading", { name: "Current goals" });
    const past = screen.getByRole("heading", { name: "Past goals" });
    expect(current.compareDocumentPosition(past) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Goal library" })).toBeNull();
    expect(mocks.tracker).not.toHaveBeenCalled();
    expect(screen.getByRole("link", { name: "New Goal" })).toHaveAttribute("href", expect.stringContaining("/goals/new?returnTo="));
    expect(screen.queryByRole("navigation", { name: "Goal library collections" })).toBeNull();
  });

  it("keeps creation available with no current goals and files past goals into books by start date", () => {
    const ended = buildGoal({ owner_id: "user-1", start_date: "2026-08-01", end_date: "2026-09-30" });
    const older = buildGoal({ id: "older-goal", owner_id: "user-1", title: "Read 12 books", start_date: "2025-03-01", end_date: "2026-02-01" });
    mocks.data.mockReturnValue({ loading: false, loadError: null, reload: vi.fn(), state: {
      userId: "user-1", asOfDate: "2026-10-08", goals: [ended, older], progress: { summaries: [summary(ended.id), summary(older.id)] },
    } });
    render(<GoalsCollectionPage />);
    expect(screen.getByRole("link", { name: "New Goal" })).toBeInTheDocument();
    expect(screen.queryByTestId("progress-tracker")).toBeNull();
    const shelf = within(document.getElementById("past-goals")!);
    expect(shelf.getAllByRole("button", { name: /^Open / }).map(book => book.getAttribute("aria-label")))
      .toEqual(["Open August 2026, 1 goal", "Open 2025, 1 goal"]);
    expect(screen.queryByRole("article", { name: `${ended.title} goal card` })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Archived goals" })).toBeNull();

    const reader = openBook("Open August 2026, 1 goal");
    expect(within(reader).getByRole("article", { name: `${ended.title} goal card` })).toBeInTheDocument();
    fireEvent.click(within(reader).getByRole("button", { name: "See details" }));
    expect(mocks.push).toHaveBeenCalledWith(`/goals/${ended.id}`);
  });

  it("files the current year from the profile date", () => {
    vi.setSystemTime(new Date("2026-01-01T03:00:00Z"));
    const december = buildGoal({ owner_id: "user-1", title: "December run", start_date: "2025-12-01", end_date: "2025-12-20" });
    mocks.data.mockReturnValue({ loading: false, loadError: null, reload: vi.fn(), state: {
      userId: "user-1", goals: [december], asOfDate: "2025-12-31",
      progress: { summaries: [summary(december.id)] },
    } });
    render(<GoalsCollectionPage />);
    expect(within(document.getElementById("past-goals")!).getByRole("button", { name: "Open December 2025, 1 goal" })).toBeInTheDocument();
  });

  function loadArchive(extra: ReturnType<typeof buildGoal>[] = []) {
    const ended = buildGoal({ owner_id: "user-1", title: "Run a 10k", end_date: "2026-09-30" });
    const archived = buildGoal({ id: "archived-goal", owner_id: "user-1", title: "Learn the cello", category: "personal", archived_at: "2026-09-15T00:00:00Z", end_date: "2027-01-01" });
    const goals = [ended, archived, ...extra];
    mocks.data.mockReturnValue({ loading: false, loadError: null, reload: vi.fn(), state: {
      userId: "user-1", asOfDate: "2026-10-08", goals,
      progress: { summaries: goals.map(goal => summary(goal.id, goal.archived_at ? { lifecycle: "archived", outcome: "in_progress" } : {})) },
    } });
    return { ended, archived };
  }

  it("keeps archived goals collapsed, then opens a compact row into the goal", () => {
    loadArchive();
    render(<GoalsCollectionPage />);
    const past = screen.getByRole("heading", { name: "Past goals" });
    const archivedHeading = screen.getByRole("heading", { name: /Archived goals/ });
    expect(past.compareDocumentPosition(archivedHeading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const archivedSection = document.getElementById("archived-goals")!;
    expect(within(archivedHeading).getByText("1")).toBeInTheDocument();
    expect(within(archivedSection).queryByRole("article")).toBeNull();
    expect(within(archivedSection).queryByRole("button", { name: /Restore/ })).toBeNull();
    expect(within(document.getElementById("past-goals")!).getAllByRole("button", { name: /^Open / })).toHaveLength(1);

    fireEvent.click(within(archivedHeading).getByRole("button", { name: /Archived goals/ }));
    const row = within(archivedSection).getByRole("button", { name: /Learn the cello/ });
    expect(row).toHaveTextContent("Sep 15, 2026");
    expect(within(archivedSection).queryByRole("article")).toBeNull();
    fireEvent.click(row);
    expect(mocks.push).toHaveBeenCalledWith("/goals/archived-goal");
    expect(within(openBook("Open August 2026, 1 goal")).getByRole("article", { name: "Run a 10k goal card" })).toBeInTheDocument();
  });

  it("keeps a large archive as rows and remembers that it was open", async () => {
    const extra = Array.from({ length: 40 }, (_, index) => buildGoal({
      id: `archived-${index}`,
      owner_id: "user-1",
      title: `Archived goal ${index}`,
      archived_at: "2026-08-01T00:00:00Z",
      end_date: null,
    }));
    loadArchive(extra);
    const { unmount } = render(<GoalsCollectionPage />);
    const archivedSection = document.getElementById("archived-goals")!;
    expect(within(archivedSection).queryByRole("list")).toBeNull();
    expect(screen.queryByRole("article", { name: /Archived goal 0 goal card/ })).toBeNull();

    fireEvent.click(within(archivedSection).getByRole("button", { name: /Archived goals/ }));
    expect(within(within(archivedSection).getByRole("list")).getAllByRole("button")).toHaveLength(41);
    expect(sessionStorage.getItem(GOALS_ARCHIVE_OPEN_KEY)).toBe("1");
    unmount();

    render(<GoalsCollectionPage />);
    await waitFor(() => {
      expect(within(document.getElementById("archived-goals")!).getByRole("button", { name: /Learn the cello/ })).toBeInTheDocument();
    });
  });

  it("lets a fused current goal stay a draggable 3D card", () => {
    const goal = buildGoal({ title: "Write six chapters", target_basis: "lifetime", target_count: 6, reward_text: "A weekend away" });
    mocks.data.mockReturnValue({
      loading: false,
      loadError: null,
      reload: vi.fn(),
      state: {
        userId: "user-1", asOfDate: "2026-10-08",
        goals: [goal],
        progress: {
          summaries: [summary(goal.id, {
            creditedUnitCount: 6,
            expectedUnitCount: 6,
            placementTerminal: false,
            lifecycle: "active",
            outcome: "in_progress",
          })],
        },
      },
    });
    render(<GoalsCollectionPage />);
    expect(screen.getByRole("status")).toHaveTextContent("6 / 6 completions");
    fireEvent.focus(document.querySelector("[data-goal-progress-card]")!);
    expect(document.querySelector(".tempo-card-surface")).toHaveAttribute("data-rotatable", "true");
    expect(document.querySelector("[data-reassembly]")).toHaveAttribute("data-fused", "true");
    expect(document.querySelector("[data-reassembly]")).not.toHaveAttribute("data-flat");
    expect(document.querySelector("[data-card-solid]")).not.toBeNull();
    expect(document.querySelector("[data-ghost]")).toBeNull();
  });

  it("opens goal details on the demo goal route", () => {
    navigation.pathname = "/demo/goals";
    const ended = buildGoal({ owner_id: "user-1", end_date: "2026-09-30" });
    mocks.data.mockReturnValue({ loading: false, loadError: null, reload: vi.fn(), state: {
      userId: "user-1", asOfDate: "2026-10-08", goals: [ended], progress: { summaries: [summary(ended.id)] },
    } });
    render(<GoalsCollectionPage />);
    fireEvent.click(within(openBook("Open August 2026, 1 goal")).getByRole("button", { name: "See details" }));
    expect(mocks.push).toHaveBeenCalledWith(`/demo/goals/${ended.id}`);
  });
});
