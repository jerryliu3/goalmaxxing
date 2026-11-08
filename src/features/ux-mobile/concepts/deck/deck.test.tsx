import { useState } from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { MotionGlobalConfig } from "motion/react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { DeckConcept } from "@/features/ux-mobile/concepts/deck/deck-app";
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
      <DeckConcept tab={tab} onTabChange={setTab} compact />
    </StudyProvider>
  );
}

function tabBar() {
  return within(screen.getByRole("navigation", { name: "Tabs" }));
}

describe("Deck concept", () => {
  it("completes the top card with a swipe and fills the day's progress row", () => {
    render(<App />);
    const deck = screen.getByRole("group", { name: "Today's deck" });
    expect(screen.getByRole("img", { name: "1 of 4 done today" })).toBeInTheDocument();

    fireEvent.keyDown(within(deck).getByRole("group", { name: "Tempo run, 7:30 AM · in 20 min" }), { key: "ArrowRight" });
    expect(screen.getByRole("status")).toHaveTextContent("Tempo run done · 8 of 17 this week");
    expect(screen.getByRole("img", { name: "2 of 4 done today" })).toBeInTheDocument();
    expect(within(deck).getByRole("group", { name: "Launch notes, 11:00 AM · in 4 hr" })).toBeInTheDocument();
  });

  it("sends a card to the back, clears the deck, and ends on the review", () => {
    render(<App />);
    const deck = screen.getByRole("group", { name: "Today's deck" });
    fireEvent.click(screen.getByRole("button", { name: "Not now" }));
    expect(within(deck).getByRole("group", { name: "Launch notes, 11:00 AM · in 4 hr" })).toBeInTheDocument();

    fireEvent.keyDown(screen.getByRole("button", { name: "Complete Launch notes" }), { key: "Enter" });
    fireEvent.keyDown(within(deck).getByRole("group", { name: "Read, 9:30 PM · in 14 hr" }), { key: "ArrowRight" });
    fireEvent.keyDown(within(deck).getByRole("group", { name: "Tempo run, 7:30 AM · in 20 min" }), { key: "ArrowRight" });
    expect(screen.getByRole("img", { name: "4 of 4 done today" })).toBeInTheDocument();

    fireEvent.keyDown(within(deck).getByRole("group", { name: "1 session slipped" }), { key: "ArrowLeft" });
    const cleared = within(deck).getByRole("region", { name: "Day cleared" });
    expect(within(cleared).getByRole("button", { name: "Deep work" })).toBeInTheDocument();

    fireEvent.click(within(cleared).getByRole("button", { name: "Review" }));
    expect(screen.getByRole("dialog", { name: "Recovery" })).toBeInTheDocument();
  });

  it("shows the day as a list, and back in the deck opens Move for the top card", () => {
    render(<App />);
    const toggle = screen.getByRole("button", { name: "List view" });
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByRole("group", { name: "Today's deck" })).not.toBeInTheDocument();
    for (const title of ["Deep work", "Tempo run", "Launch notes", "Read"]) {
      expect(screen.getByRole("button", { name: title })).toBeInTheDocument();
    }

    fireEvent.click(toggle);
    fireEvent.click(screen.getByRole("button", { name: "Move" }));
    expect(screen.getByRole("dialog", { name: "Tempo run" })).toBeInTheDocument();
  });

  it("turns a goal cover over and opens the goal", () => {
    render(<App />);
    fireEvent.click(tabBar().getByRole("button", { name: "Goals" }));
    const cover = within(screen.getByRole("region", { name: "Goals" })).getByRole("article", { name: "Tempo run" });
    const back = within(cover).getByRole("button", { name: "Turn back" });
    expect(back.closest("[inert]")).not.toBeNull();

    fireEvent.click(within(cover).getByRole("button", { name: "Turn over Tempo run" }));
    expect(back.closest("[inert]")).toBeNull();
    expect(within(cover).getByText("Weeks on cadence")).toBeInTheDocument();

    fireEvent.click(within(cover).getByRole("button", { name: "Open goal" }));
    expect(within(screen.getByRole("region", { name: "Tempo run" })).getByRole("region", { name: "The plan" })).toBeInTheDocument();
  });

  it("plays one story into the next and marks the rings seen", () => {
    render(<App />);
    fireEvent.click(tabBar().getByRole("button", { name: "Growth" }));
    fireEvent.click(screen.getByRole("button", { name: "This week story" }));
    const week = screen.getByRole("region", { name: "This week story" });
    expect(within(week).getByText("This week so far")).toBeInTheDocument();
    expect(within(week).getByRole("button", { name: "Previous" })).toBeDisabled();

    for (let slide = 0; slide < 4; slide += 1) {
      fireEvent.click(within(week).getByRole("button", { name: "Next" }));
    }
    const month = screen.getByRole("region", { name: "October story" });
    expect(within(month).getByText("October so far")).toBeInTheDocument();

    fireEvent.click(within(month).getByRole("button", { name: "Close" }));
    expect(screen.getByRole("button", { name: "This week story, seen" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "October story, seen" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Records story" })).toBeInTheDocument();
  });

  it("cheers a moment with a swipe, undoes it, and catches up", () => {
    render(<App />);
    fireEvent.click(tabBar().getByRole("button", { name: "Community" }));
    const moments = screen.getByRole("group", { name: "Moments" });
    fireEvent.keyDown(within(moments).getByRole("group", { name: "Maya: Yoga" }), { key: "ArrowRight" });
    expect(screen.getByRole("status")).toHaveTextContent("You cheered Maya");
    expect(within(moments).getByRole("group", { name: "Jordan: Ship the zine" })).toBeInTheDocument();

    fireEvent.click(within(screen.getByRole("status")).getByRole("button", { name: "Undo" }));
    expect(within(moments).getByRole("group", { name: "Maya: Yoga" })).toHaveTextContent("4 cheers");

    for (let card = 0; card < 4; card += 1) {
      fireEvent.click(screen.getByRole("button", { name: "Skip" }));
    }
    fireEvent.click(within(within(moments).getByRole("region", { name: "Caught up" })).getByRole("button", { name: "See them again" }));
    expect(within(moments).getByRole("group", { name: "Maya: Yoga" })).toBeInTheDocument();
  });
});
