import { useState } from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MotionGlobalConfig } from "motion/react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { BentoConcept } from "@/features/ux-mobile/concepts/bento/bento-app";
import type { TabKey } from "@/features/ux-mobile/kit/nav-context";
import { StudyProvider } from "@/features/ux-mobile/study-state";

vi.mock("motion/react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("motion/react")>()),
  useReducedMotion: () => true,
}));

beforeAll(() => {
  MotionGlobalConfig.skipAnimations = true;
});

function App() {
  const [tab, setTab] = useState<TabKey>("calendar");
  return (
    <StudyProvider>
      <BentoConcept tab={tab} onTabChange={setTab} compact />
    </StudyProvider>
  );
}

function tabBar() {
  return within(screen.getByRole("navigation", { name: "Tabs" }));
}

function summaryTiles() {
  return within(screen.getByRole("group", { name: "Summary tiles" }));
}

function tileOrder() {
  return summaryTiles()
    .getAllByRole("button")
    .map((button) => button.getAttribute("aria-label"));
}

async function chooseFromMenu(tile: string, item: string) {
  fireEvent.contextMenu(summaryTiles().getByRole("button", { name: tile }));
  fireEvent.click(screen.getByRole("menuitem", { name: item }));
  await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
}

describe("Bento concept", () => {
  it("zooms the Today tile into its list, and the tiles keep up", () => {
    render(<App />);
    fireEvent.click(summaryTiles().getByRole("button", { name: "Today: 1 of 4 done" }));
    const today = screen.getByRole("region", { name: "Today" });
    fireEvent.keyDown(within(today).getByRole("button", { name: "Complete Tempo run" }), { key: "Enter" });

    expect(screen.getByRole("status")).toHaveTextContent("Tempo run done · 8 of 17 this week");
    expect(summaryTiles().getByRole("button", { name: "Today: 2 of 4 done" })).toBeInTheDocument();
    expect(summaryTiles().getByRole("button", { name: /^Next up: Launch notes/ })).toBeInTheDocument();
  });

  it("moves and hides tiles from the long-press menu", async () => {
    render(<App />);
    expect(tileOrder().indexOf("Ask coach")).toBeGreaterThan(tileOrder().indexOf("Review: 1 to review"));

    await chooseFromMenu("Ask coach", "Move up");
    await waitFor(() => expect(tileOrder().indexOf("Ask coach")).toBeLessThan(tileOrder().indexOf("Review: 1 to review")));

    await chooseFromMenu("Maya: 9 of 12 this week", "Hide");
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Maya hidden"));
    expect(summaryTiles().queryByRole("button", { name: "Maya: 9 of 12 this week" })).not.toBeInTheDocument();
  });

  it("removes a tile in edit mode and adds one from the gallery", () => {
    render(<App />);
    const summary = screen.getByRole("region", { name: "Summary" });
    fireEvent.click(within(summary).getByRole("button", { name: "Edit" }));
    fireEvent.click(within(summary).getByRole("button", { name: "Remove Check-in" }));

    const gallery = within(summary).getByRole("region", { name: "Add tiles" });
    expect(within(gallery).getByRole("button", { name: "Add Check-in" })).toBeInTheDocument();
    fireEvent.click(within(gallery).getByRole("button", { name: "Add Level" }));
    fireEvent.click(within(summary).getByRole("button", { name: "Done" }));

    expect(summaryTiles().getByRole("button", { name: /^Level 14: / })).toBeInTheDocument();
    expect(summaryTiles().queryByRole("button", { name: "Daily check-in" })).not.toBeInTheDocument();
  });

  it("opens a goal tile into weekly bars you can tap", () => {
    render(<App />);
    fireEvent.click(tabBar().getByRole("button", { name: "Goals" }));
    fireEvent.click(screen.getByRole("button", { name: "Tempo run: 1 of 3 this week" }));
    const goal = screen.getByRole("region", { name: "Tempo run" });

    fireEvent.click(within(goal).getByRole("button", { name: "Week of Oct 5: 3 of 3" }));
    expect(within(goal).getByRole("button", { name: "Week of Oct 5: 3 of 3" })).toHaveAttribute("aria-pressed", "true");
    expect(within(goal).getByText("Week of Oct 5")).toBeInTheDocument();
  });

  it("reads trends as sentences and opens one into its weeks", () => {
    render(<App />);
    fireEvent.click(tabBar().getByRole("button", { name: "Growth" }));
    const growth = screen.getByRole("region", { name: "Growth" });
    expect(within(within(growth).getByRole("group", { name: "Half marathon" })).getByRole("progressbar")).toBeInTheDocument();

    fireEvent.click(within(growth).getByRole("button", { name: /^Sessions a week: / }));
    const trend = screen.getByRole("region", { name: "Sessions a week" });
    expect(within(trend).getByText(/a week lately, (up from|down from|about the same as)/)).toBeInTheDocument();
    expect(within(trend).getAllByRole("img", { name: /^Week of / })).toHaveLength(12);
  });

  it("shares people as ring tiles and keeps the crew tile informational", () => {
    render(<App />);
    fireEvent.click(tabBar().getByRole("button", { name: "Community" }));
    const sharing = screen.getByRole("region", { name: "Sharing" });
    expect(within(sharing).queryByRole("button", { name: /^Sunrise Crew/ })).not.toBeInTheDocument();

    fireEvent.click(within(sharing).getByRole("button", { name: "Challenges: 2 joined" }));
    expect(within(screen.getByRole("region", { name: "Challenges" })).getByRole("button", { name: "Join" })).toBeInTheDocument();
  });
});
