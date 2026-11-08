import { useState } from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { MotionGlobalConfig } from "motion/react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { TimelineConcept } from "@/features/ux-mobile/concepts/timeline/timeline-app";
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
      <TimelineConcept tab={tab} onTabChange={setTab} compact />
    </StudyProvider>
  );
}

function tabBar() {
  return within(screen.getByRole("navigation", { name: "Tabs" }));
}

describe("Timeline concept", () => {
  it("moves a block in 15-minute steps and saves it from the bar", () => {
    render(<App />);
    expect(screen.getByRole("heading", { name: "Thursday" })).toBeInTheDocument();
    expect(screen.getByText("October 22 · 3 left")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Now, 7:10 AM" })).toBeInTheDocument();

    fireEvent.keyDown(screen.getByRole("button", { name: "Deep work, 6:30 AM · done" }), { key: "ArrowDown" });
    expect(screen.queryByRole("region", { name: "Staged changes" })).not.toBeInTheDocument();

    fireEvent.keyDown(screen.getByRole("button", { name: "Tempo run, 7:30 AM" }), { key: "ArrowDown" });
    expect(screen.getByRole("button", { name: "Tempo run, 7:45 AM · not saved" })).toBeInTheDocument();
    const bar = screen.getByRole("region", { name: "Staged changes" });
    expect(bar).toHaveTextContent("1 change not saved");

    fireEvent.click(within(bar).getByRole("button", { name: "Save" }));
    expect(screen.getByRole("status")).toHaveTextContent("Plan saved · 1 change");
    expect(screen.getByRole("button", { name: "Tempo run, 7:45 AM" })).toBeInTheDocument();
  });

  it("reviews the slip from the tray and lands it on the rail as a draft", () => {
    render(<App />);
    const tray = screen.getByRole("region", { name: "Needs a time" });
    expect(within(tray).getByText("1 session slipped")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Strength,/ })).not.toBeInTheDocument();

    fireEvent.click(within(tray).getByRole("button", { name: "Review" }));
    const sheet = screen.getByRole("dialog", { name: "Recovery" });
    fireEvent.click(within(sheet).getByRole("button", { name: "Today · 6:00 PM" }));
    expect(screen.getByRole("button", { name: "Strength, 6:00 PM · not saved" })).toBeInTheDocument();

    fireEvent.click(within(sheet).getByRole("button", { name: "Save" }));
    expect(screen.getByRole("button", { name: "Strength, 6:00 PM" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Needs a time" })).not.toBeInTheDocument();
  });

  it("picks days from the week strip and the month, and gives an anytime session a time", () => {
    render(<App />);
    fireEvent.click(within(screen.getByRole("group", { name: "Week" })).getByRole("button", { name: "Saturday, Oct 24" }));
    expect(screen.getByRole("heading", { name: "Saturday" })).toBeInTheDocument();
    expect(screen.getByText("October 24 · 2 planned")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Pick a time for Call Grandma" }));
    const menu = screen.getByRole("menu", { name: "Call Grandma" });
    fireEvent.click(within(menu).getByRole("menuitem", { name: "Afternoon · 2:00 PM" }));
    expect(screen.getByRole("button", { name: "Call Grandma, 2:00 PM · not saved" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Pick a time for Call Grandma" })).not.toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Staged changes" })).toHaveTextContent("1 change not saved");

    fireEvent.click(screen.getByRole("button", { name: "Show month" }));
    const month = screen.getByRole("group", { name: "October 2026" });
    fireEvent.click(within(month).getByRole("button", { name: "Tuesday, Oct 20: 1 missed" }));
    expect(screen.getByRole("heading", { name: "Tuesday" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Show month" })).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByRole("button", { name: "Deep work, 6:30 AM · done" })).toBeInTheDocument();
    expect(screen.queryByRole("img", { name: /^Now,/ })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Today" }));
    expect(screen.getByRole("heading", { name: "Thursday" })).toBeInTheDocument();
  });

  it("completes and moves a goal's next session from its row menu", () => {
    render(<App />);
    fireEvent.click(tabBar().getByRole("button", { name: "Goals" }));
    const health = within(screen.getByRole("region", { name: "Goals" })).getByRole("region", { name: "Health" });
    expect(within(health).getByText("1 of 3 · Next 7:30 AM · in 20 min")).toBeInTheDocument();

    fireEvent.contextMenu(within(health).getByRole("button", { name: "Tempo run" }));
    fireEvent.click(within(screen.getByRole("menu", { name: "Tempo run" })).getByRole("menuitem", { name: "Complete next" }));
    expect(screen.getByRole("status")).toHaveTextContent("Tempo run done · 8 of 17 this week");
    expect(within(health).getByText("2 of 3 · Next Saturday · 8:00 AM")).toBeInTheDocument();

    fireEvent.contextMenu(within(health).getByRole("button", { name: "Strength" }));
    fireEvent.click(within(screen.getByRole("menu", { name: "Strength" })).getByRole("menuitem", { name: "Move next" }));
    expect(screen.getByRole("dialog", { name: "Strength" })).toBeInTheDocument();
  });

  it("reads a goal page in time order, with today on the milestones line", () => {
    render(<App />);
    fireEvent.click(tabBar().getByRole("button", { name: "Goals" }));
    fireEvent.click(within(screen.getByRole("region", { name: "Goals" })).getByRole("button", { name: "Tempo run" }));

    const page = screen.getByRole("region", { name: "Tempo run" });
    expect(within(page).getByRole("region", { name: "This week" })).toBeInTheDocument();
    const stops = within(within(page).getByRole("region", { name: "Milestones" })).getAllByRole("listitem");
    expect(stops.map((stop) => stop.textContent)).toEqual([
      "10K under 50Reached Sep 12",
      "TodayOct 22",
      "Half marathonPlanned for Nov 29",
      "Season donePlanned for Dec 31",
    ]);
    expect(within(page).getByRole("region", { name: "The plan" })).toBeInTheDocument();
  });

  it("zooms from the year into a month and a day, and back out with the control", () => {
    render(<App />);
    fireEvent.click(tabBar().getByRole("button", { name: "Growth" }));
    const zoom = screen.getByRole("group", { name: "Zoom" });
    expect(within(zoom).getByRole("button", { name: "Month" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("heading", { name: "October 2026" })).toBeInTheDocument();

    fireEvent.click(within(zoom).getByRole("button", { name: "Year" }));
    const year = screen.getByRole("group", { name: "2026" });
    expect(within(year).getByRole("button", { name: "November: nothing yet" })).toBeDisabled();
    fireEvent.click(within(year).getByRole("button", { name: /^September: \d+ sessions$/ }));
    expect(screen.getByRole("heading", { name: "September 2026" })).toBeInTheDocument();
    expect(within(zoom).getByRole("button", { name: "Month" })).toHaveAttribute("aria-pressed", "true");

    fireEvent.click(screen.getByRole("button", { name: "Next month" }));
    expect(screen.getByRole("heading", { name: "October 2026" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Next month" })).toBeDisabled();

    const days = screen.getByRole("group", { name: "October days" });
    expect(within(days).getByRole("button", { name: "Friday, Oct 23: ahead" })).toBeDisabled();
    fireEvent.click(within(days).getByRole("button", { name: "Tuesday, Oct 20: 2 sessions" }));
    expect(screen.getByRole("heading", { name: "Tuesday, October 20" })).toBeInTheDocument();
    expect(screen.getByText("2 of 3 done")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Next day" }));
    expect(screen.getByRole("heading", { name: "Wednesday, October 21" })).toBeInTheDocument();
    expect(screen.getByText("1 of 1 done")).toBeInTheDocument();

    fireEvent.click(within(zoom).getByRole("button", { name: "Month" }));
    expect(screen.getByRole("heading", { name: "October 2026" })).toBeInTheDocument();
  });

  it("puts your day and Maya's on one clock and cheers her once", () => {
    render(<App />);
    fireEvent.click(tabBar().getByRole("button", { name: "Community" }));
    expect(screen.getByText("You have 3 left today. Maya has 2.")).toBeInTheDocument();

    const maya = screen.getByRole("group", { name: "Maya" });
    expect(within(maya).getByRole("img", { name: "Yoga, 6:45 AM · done" })).toBeInTheDocument();
    expect(within(maya).getByRole("img", { name: "Morning run, 6:30 PM" })).toBeInTheDocument();
    expect(within(screen.getByRole("group", { name: "You" })).getByRole("button", { name: "Tempo run, 7:30 AM" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Cheer Maya" }));
    expect(screen.getByRole("status")).toHaveTextContent("You cheered Maya");
    expect(screen.getByRole("button", { name: "Cheered" })).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "Jordan" }));
    expect(screen.getByRole("region", { name: "Jordan" })).toBeInTheDocument();
  });
});
