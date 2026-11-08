import { useState } from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { MotionGlobalConfig } from "motion/react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { WalletConcept } from "@/features/ux-mobile/concepts/wallet/wallet-app";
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
      <WalletConcept tab={tab} onTabChange={setTab} compact />
    </StudyProvider>
  );
}

function tabBar() {
  return within(screen.getByRole("navigation", { name: "Tabs" }));
}

describe("Wallet concept", () => {
  it("checks in from the boarding pass stub, and the next pass takes its place", () => {
    render(<App />);
    const next = screen.getByRole("region", { name: "Next up" });
    expect(within(next).getByRole("button", { name: "Tempo run pass, 7:30 AM · in 20 min" })).toBeInTheDocument();

    fireEvent.keyDown(within(next).getByRole("button", { name: "Complete Tempo run" }), { key: "Enter" });
    expect(screen.getByRole("status")).toHaveTextContent("Tempo run done · 8 of 17 this week");
    expect(within(next).getByRole("button", { name: "Launch notes pass, 11:00 AM · in 4 hr" })).toBeInTheDocument();
  });

  it("fans out the rest of today and completes a pass in place", () => {
    render(<App />);
    const rest = screen.getByRole("region", { name: "Rest of today" });
    fireEvent.click(within(rest).getByRole("button", { name: "Rest of today: show 3 passes" }));
    expect(within(rest).getByRole("button", { name: "Show less" })).toBeInTheDocument();

    fireEvent.keyDown(within(rest).getByRole("button", { name: "Complete Launch notes" }), { key: "Enter" });
    expect(screen.getByRole("status")).toHaveTextContent("Launch notes done · 8 of 17 this week");
  });

  it("rebooks a slipped session and saves it from the Save bar", () => {
    render(<App />);
    const rebook = screen.getByRole("group", { name: "Rebook Strength" });
    expect(within(rebook).getByText("Missed Tuesday")).toBeInTheDocument();

    fireEvent.click(within(rebook).getByRole("button", { name: "Rebook" }));
    fireEvent.click(within(rebook).getByRole("button", { name: "Saturday · 10:00 AM" }));
    expect(within(rebook).getByText("Saturday · 10:00 AM · not saved")).toBeInTheDocument();

    fireEvent.click(within(screen.getByRole("region", { name: "Staged changes" })).getByRole("button", { name: "Save" }));
    expect(screen.queryByRole("group", { name: "Rebook Strength" })).not.toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "Coming up" })).getAllByRole("button", { name: "Strength" })).toHaveLength(2);
  });

  it("brings a goal card forward with its back, then spreads the stack again", () => {
    render(<App />);
    fireEvent.click(tabBar().getByRole("button", { name: "Goals" }));
    const goals = screen.getByRole("region", { name: "Goals" });
    const card = within(goals).getByRole("button", { name: "Tempo run: 1 of 3 this week" });
    expect(card).toHaveAttribute("aria-expanded", "false");

    fireEvent.click(card);
    expect(card).toHaveAttribute("aria-expanded", "true");
    expect(within(within(goals).getByRole("region", { name: "Recent" })).getByText("Saturday, Oct 17")).toBeInTheDocument();

    fireEvent.click(within(goals).getByRole("button", { name: "Show all 8 cards" }));
    expect(card).toHaveAttribute("aria-expanded", "false");
    expect(within(goals).queryByRole("region", { name: "Recent" })).not.toBeInTheDocument();
  });

  it("switches goals to a list that opens the goal page", () => {
    render(<App />);
    fireEvent.click(tabBar().getByRole("button", { name: "Goals" }));
    const goals = screen.getByRole("region", { name: "Goals" });
    fireEvent.click(within(goals).getByRole("button", { name: "List view" }));
    expect(within(goals).queryByRole("list", { name: "Goal cards" })).not.toBeInTheDocument();

    fireEvent.click(within(goals).getByRole("button", { name: "Read" }));
    expect(within(screen.getByRole("region", { name: "Read" })).getByRole("region", { name: "The plan" })).toBeInTheDocument();
  });

  it("breaks a day of weekly activity down by category and opens a statement", () => {
    render(<App />);
    fireEvent.click(tabBar().getByRole("button", { name: "Growth" }));
    const activity = screen.getByRole("region", { name: "Weekly activity" });
    fireEvent.click(within(activity).getByRole("button", { name: "Monday: 3 of 3" }));
    const breakdown = within(activity).getByRole("list", { name: "Monday by category" });
    expect(within(breakdown).getAllByRole("listitem")).toHaveLength(3);

    fireEvent.click(screen.getByRole("button", { name: "September 2026" }));
    const statement = screen.getByRole("region", { name: "September statement" });
    expect(within(statement).getByRole("region", { name: "By category" })).toBeInTheDocument();
  });

  it("cheers the partner from the shared card, joins an event, and opens a crew member", () => {
    render(<App />);
    fireEvent.click(tabBar().getByRole("button", { name: "Community" }));
    const shared = screen.getByRole("region", { name: "Shared with Maya" });
    fireEvent.click(within(shared).getByRole("button", { name: "Cheer Maya" }));
    expect(screen.getByRole("status")).toHaveTextContent("You cheered Maya");
    expect(within(shared).getByRole("button", { name: "Cheered" })).toBeDisabled();

    const sprint = screen.getByRole("article", { name: "Deep work sprint" });
    fireEvent.click(within(sprint).getByRole("button", { name: "Join" }));
    expect(within(sprint).getByRole("button", { name: "Joined" })).toHaveAttribute("aria-pressed", "true");

    fireEvent.click(screen.getByRole("button", { name: "Jordan: 11 of 14 this week" }));
    expect(screen.getByRole("region", { name: "Jordan" })).toBeInTheDocument();
  });
});
