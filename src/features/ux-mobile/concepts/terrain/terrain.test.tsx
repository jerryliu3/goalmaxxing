import { useState } from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { MotionGlobalConfig } from "motion/react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { TerrainConcept } from "@/features/ux-mobile/concepts/terrain/terrain-app";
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
      <TerrainConcept tab={tab} onTabChange={setTab} compact />
    </StudyProvider>
  );
}

function tabBar() {
  return within(screen.getByRole("navigation", { name: "Tabs" }));
}

function sessionsIn(slider: HTMLElement) {
  return Number(slider.getAttribute("aria-valuetext")?.match(/(\d+) sessions?$/)?.[1]);
}

describe("Terrain concept", () => {
  it("retargets the persistent sheet from the month canvas and stages a move", () => {
    render(<App />);
    expect(screen.getByRole("dialog", { name: "Thursday · 3 left" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Tuesday, Oct 20: 1 missed" }));
    const sheet = screen.getByRole("dialog", { name: "Tuesday · 1 missed" });
    fireEvent.click(within(sheet).getByRole("button", { name: "Sunday · 10:00 AM" }));

    expect(screen.getByRole("region", { name: "Staged changes" })).toHaveTextContent("1 change not saved");
    expect(screen.getByRole("dialog", { name: "Tuesday · All done" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Tuesday, Oct 20: all done" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sunday, Oct 25: 3 planned" })).toBeInTheDocument();
  });

  it("moves through the week from the sheet and back to today", () => {
    render(<App />);
    const week = within(screen.getByRole("dialog", { name: "Thursday · 3 left" })).getByRole("region", {
      name: "This week",
    });
    fireEvent.click(within(week).getByRole("button", { name: "Saturday" }));
    expect(screen.getByRole("dialog", { name: "Saturday · 2 planned" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Today" }));
    expect(screen.getByRole("dialog", { name: "Thursday · 3 left" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Today" })).not.toBeInTheDocument();
  });

  it("filters trails by effort and climbs the profile when a session lands", () => {
    render(<App />);
    fireEvent.click(tabBar().getByRole("button", { name: "Goals" }));
    fireEvent.click(screen.getByRole("button", { name: "Easy" }));
    expect(screen.getByRole("button", { name: "Read trail" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Tempo run trail" })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Tasks" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "All" }));
    fireEvent.click(screen.getByRole("button", { name: "Tempo run trail" }));
    const trail = screen.getByRole("region", { name: "Tempo run" });
    expect(within(within(trail).getByRole("region", { name: "Passed" })).getByText("10K under 50")).toBeInTheDocument();
    expect(within(within(trail).getByRole("region", { name: "Waypoints ahead" })).getByText("Half marathon")).toBeInTheDocument();

    const slider = within(trail).getByRole("slider", { name: "Tempo run profile" });
    const before = sessionsIn(slider);
    const thisWeek = within(trail).getByRole("region", { name: "This week" });
    fireEvent.keyDown(within(thisWeek).getAllByRole("button", { name: "Complete Tempo run" })[0], { key: "Enter" });
    expect(slider).toHaveAttribute("aria-valuetext", `This week: ${before + 1} sessions`);
  });

  it("shows what happened on a heatmap day without offering actions", () => {
    render(<App />);
    fireEvent.click(tabBar().getByRole("button", { name: "Growth" }));
    fireEvent.click(screen.getByRole("button", { name: "Mon, Oct 19: 3 sessions" }));
    const sheet = screen.getByRole("dialog", { name: "Mon, Oct 19 · 3 sessions" });
    expect(within(sheet).getByText("Deep work")).toBeInTheDocument();
    expect(within(sheet).getByText("Tempo run")).toBeInTheDocument();
    expect(within(sheet).queryByRole("button", { name: /^(Complete|Undo) / })).not.toBeInTheDocument();
  });

  it("keeps challenges in the sheet over the crew board", () => {
    render(<App />);
    fireEvent.click(tabBar().getByRole("button", { name: "Community" }));
    const sheet = screen.getByRole("dialog", { name: "Challenges · 2 joined" });
    fireEvent.click(within(sheet).getByRole("button", { name: "Join" }));
    expect(screen.getByRole("dialog", { name: "Challenges · 3 joined" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Maya" }));
    expect(within(screen.getByRole("region", { name: "Maya" })).getByRole("button", { name: "Cheer Maya" })).toBeInTheDocument();
  });
});
