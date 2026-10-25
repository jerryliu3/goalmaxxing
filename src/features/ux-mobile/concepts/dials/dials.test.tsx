import { useState } from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { MotionGlobalConfig } from "motion/react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { DialsConcept } from "@/features/ux-mobile/concepts/dials/dials-app";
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
      <DialsConcept tab={tab} onTabChange={setTab} compact />
    </StudyProvider>
  );
}

function tabBar() {
  return within(screen.getByRole("navigation", { name: "Tabs" }));
}

describe("Dials concept", () => {
  it("moves all three dials when Next up is completed", () => {
    render(<App />);
    expect(screen.getByRole("button", { name: "Today, 1 of 4" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Week, 7 of 17" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Goal score, 412, +16 on last week" })).toBeInTheDocument();

    const nextUp = screen.getByRole("region", { name: "Next up" });
    fireEvent.keyDown(within(nextUp).getByRole("button", { name: "Complete Tempo run" }), { key: "Enter" });

    expect(screen.getByRole("button", { name: "Today, 2 of 4" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Week, 8 of 17" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Goal score, 414, +18 on last week" })).toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "Next up" })).getByText("Launch notes")).toBeInTheDocument();
  });

  it("opens a dial's deep dive with a trend that switches range", () => {
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Week, 7 of 17" }));
    const dive = screen.getByRole("region", { name: "This week" });
    expect(within(dive).getByText("7 of 17 sessions, with 3 days to go.")).toBeInTheDocument();

    const slider = within(dive).getByRole("slider", { name: "Weekly completion" });
    expect(slider).toHaveAttribute("aria-valuetext", "Thu, Oct 22: 41%");

    fireEvent.click(within(within(dive).getByRole("group", { name: "Weekly completion range" })).getByRole("button", { name: "6M" }));
    const sixMonths = within(dive).getByRole("slider", { name: "Weekly completion" });
    expect(sixMonths).toHaveAttribute("aria-valuemax", "25");
    expect(sixMonths).toHaveAttribute("aria-valuetext", "This week: 41%");
  });

  it("edits which cards sit on the dashboard", () => {
    render(<App />);
    expect(screen.queryByRole("button", { name: "Level 14" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    const sheet = screen.getByRole("dialog", { name: "Edit dashboard" });
    fireEvent.click(within(sheet).getByRole("switch", { name: "Show Level" }));
    fireEvent.click(within(sheet).getByRole("switch", { name: "Show Maya's week" }));

    expect(screen.getByRole("button", { name: "Level 14" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Maya's week: 9 of 12" })).not.toBeInTheDocument();
  });

  it("starts anything from the center action", () => {
    render(<App />);
    fireEvent.click(tabBar().getByRole("button", { name: "Add" }));
    const actions = screen.getByRole("dialog", { name: "Add" });
    expect(within(actions).getByText("Tempo run · 7:30 AM · in 20 min")).toBeInTheDocument();

    fireEvent.click(within(actions).getByRole("button", { name: "Ask coach" }));
    expect(screen.getByRole("dialog", { name: "Coach" })).toBeInTheDocument();
    expect(screen.queryByRole("dialog", { name: "Add" })).not.toBeInTheDocument();
  });

  it("shows a goal's weekly bars against its target and picks a week", () => {
    render(<App />);
    fireEvent.click(tabBar().getByRole("button", { name: "Goals" }));
    fireEvent.click(screen.getByRole("button", { name: "Tempo run" }));
    const goal = screen.getByRole("region", { name: "Tempo run" });
    expect(within(goal).getByText("1 of 3")).toBeInTheDocument();

    fireEvent.click(within(goal).getByRole("button", { name: "Week of Sep 28: 3 of 3" }));
    expect(within(goal).getByText("Week of Sep 28")).toBeInTheDocument();
    expect(within(goal).getByText("3 of 3")).toBeInTheDocument();
  });
});
