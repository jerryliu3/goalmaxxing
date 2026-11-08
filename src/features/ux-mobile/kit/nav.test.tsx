import { useState } from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MotionGlobalConfig } from "motion/react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { MobileApp } from "@/features/ux-mobile/kit/nav";
import { useMobileNav, type Route, type TabKey } from "@/features/ux-mobile/kit/nav-context";
import { Screen } from "@/features/ux-mobile/kit/screen";
import { Sheet } from "@/features/ux-mobile/kit/sheet";
import { INITIAL_STUDY_STATE, type StudyState } from "@/features/ux-mobile/model";
import { StudyProvider } from "@/features/ux-mobile/study-state";

vi.mock("motion/react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("motion/react")>()),
  useReducedMotion: () => true,
}));

beforeAll(() => {
  MotionGlobalConfig.skipAnimations = true;
});

function Root({ tab }: { tab: TabKey }) {
  const nav = useMobileNav();
  return (
    <Screen title={`${tab} root`} large>
      <button type="button" onClick={() => nav.push("detail", { from: tab })}>
        Open detail
      </button>
      <button type="button" onClick={() => nav.openSheet("note")}>
        Open note
      </button>
    </Screen>
  );
}

function Detail({ route }: { route: Route }) {
  const nav = useMobileNav();
  return (
    <Screen title={`Detail from ${route.params.from}`}>
      <button type="button" onClick={() => nav.push("detail", { from: `${route.params.from} again` })}>
        Go deeper
      </button>
    </Screen>
  );
}

function Harness({ initialState = INITIAL_STUDY_STATE }: { initialState?: StudyState }) {
  const [tab, setTab] = useState<TabKey>("calendar");
  return (
    <StudyProvider initialState={initialState}>
      <MobileApp
        tab={tab}
        onTabChange={setTab}
        renderRoot={(key) => <Root tab={key} />}
        renderRoute={(route) => <Detail route={route} />}
        renderSheet={(route) =>
          route.name === "note" ? (
            <Sheet title="Note">
              <p>Sheet body</p>
            </Sheet>
          ) : undefined
        }
      />
    </StudyProvider>
  );
}

function tab(name: string) {
  return within(screen.getByRole("navigation", { name: "Tabs" })).getByRole("button", { name });
}

describe("MobileApp navigation", () => {
  it("keeps each tab's stack while switching tabs", () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole("button", { name: "Open detail" }));
    expect(screen.getByRole("region", { name: "Detail from calendar" })).toBeInTheDocument();

    fireEvent.click(tab("Goals"));
    expect(tab("Goals")).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("region", { name: "goals root" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Detail from calendar" })).not.toBeInTheDocument();

    fireEvent.click(tab("Agenda"));
    expect(screen.getByRole("region", { name: "Detail from calendar" })).toBeInTheDocument();
  });

  it("pops one screen with Back and to the root when the active tab is tapped again", async () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole("button", { name: "Open detail" }));
    fireEvent.click(
      within(screen.getByRole("region", { name: "Detail from calendar" })).getByRole("button", { name: "Go deeper" })
    );
    const deeper = screen.getByRole("region", { name: "Detail from calendar again" });

    fireEvent.click(within(deeper).getByRole("button", { name: "Back" }));
    await waitFor(() => expect(deeper).not.toBeInTheDocument());
    expect(screen.getByRole("region", { name: "Detail from calendar" })).toBeInTheDocument();

    fireEvent.click(tab("Agenda"));
    await waitFor(() =>
      expect(screen.queryByRole("region", { name: "Detail from calendar" })).not.toBeInTheDocument()
    );
    expect(screen.getByRole("region", { name: "calendar root" }).closest("[inert]")).toBeNull();
  });

  it("opens a sheet over the current screen and closes it", () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole("button", { name: "Open note" }));
    const sheet = screen.getByRole("dialog", { name: "Note" });
    expect(within(sheet).getByText("Sheet body")).toBeInTheDocument();

    fireEvent.click(within(sheet).getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog", { name: "Note" })).not.toBeInTheDocument();
  });

  it("offers the daily check-in once: Skip dismisses it, Open shows Recap and Next", () => {
    const { unmount } = render(<Harness />);
    const prompt = screen.getByRole("region", { name: "Daily check-in" });
    fireEvent.click(within(prompt).getByRole("button", { name: "Skip" }));
    expect(screen.queryByRole("region", { name: "Daily check-in" })).not.toBeInTheDocument();
    unmount();

    render(<Harness />);
    fireEvent.click(
      within(screen.getByRole("region", { name: "Daily check-in" })).getByRole("button", { name: "Open" })
    );
    const sheet = screen.getByRole("dialog", { name: "Daily check-in" });
    expect(within(sheet).getByRole("button", { name: "Recap" })).toHaveAttribute("aria-pressed", "true");
    expect(within(sheet).getByRole("button", { name: "Next" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Daily check-in" })).not.toBeInTheDocument();
  });

  it("collects staged changes in one Save bar", () => {
    render(
      <Harness
        initialState={{
          ...INITIAL_STUDY_STATE,
          checkIn: "skipped",
          draft: { "strength-tue": { date: "2026-10-25", time: "10:00" } },
        }}
      />
    );
    const bar = screen.getByRole("region", { name: "Staged changes" });
    expect(bar).toHaveTextContent("1 change not saved");

    fireEvent.click(within(bar).getByRole("button", { name: "Save" }));
    expect(screen.queryByRole("region", { name: "Staged changes" })).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Plan saved · 1 change");
  });
});
