import { useState } from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { MotionGlobalConfig } from "motion/react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { ItineraryConcept } from "@/features/ux-mobile/concepts/itinerary/itinerary-app";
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
      <ItineraryConcept tab={tab} onTabChange={setTab} compact />
    </StudyProvider>
  );
}

function tabBar() {
  return within(screen.getByRole("navigation", { name: "Tabs" }));
}

describe("Itinerary concept", () => {
  it("checks in from the Happening now hero, and the next stop moves up", () => {
    render(<App />);
    const agenda = screen.getByRole("region", { name: "Agenda" });
    const hero = within(agenda).getByRole("region", { name: "Happening now" });
    expect(within(hero).getByText("7:30 AM · in 20 min")).toBeInTheDocument();

    fireEvent.keyDown(within(hero).getByRole("button", { name: "Complete Tempo run" }), { key: "Enter" });
    expect(screen.getByRole("status")).toHaveTextContent("Tempo run done · 8 of 17 this week");
    expect(within(within(agenda).getByRole("region", { name: "Up next" })).getByText("Launch notes")).toBeInTheDocument();
    expect(
      within(within(agenda).getByRole("region", { name: "Today" })).getByRole("button", { name: /^Tempo run · / })
    ).toBeInTheDocument();
  });

  it("keeps a stop's action in its bottom bar and offers a compact view", () => {
    render(<App />);
    const agenda = screen.getByRole("region", { name: "Agenda" });
    fireEvent.click(within(agenda).getByRole("button", { name: /^Launch notes · / }));
    const page = screen.getByRole("region", { name: "Launch notes" });
    fireEvent.keyDown(within(page).getByRole("button", { name: "Complete Launch notes" }), { key: "Enter" });
    expect(within(page).getByText("Checked in")).toBeInTheDocument();
    fireEvent.click(within(page).getByRole("button", { name: "Back" }));

    fireEvent.click(within(agenda).getByRole("button", { name: "Compact view" }));
    expect(within(agenda).getByRole("button", { name: "Compact view" })).toHaveAttribute("aria-pressed", "true");
    const tomorrow = within(agenda).getByRole("region", { name: "Tomorrow" });
    expect(within(tomorrow).getByRole("button", { name: "Complete Deep work" })).toBeInTheDocument();
  });

  it("plans a goal step by step to the review card", () => {
    render(<App />);
    fireEvent.click(within(screen.getByRole("region", { name: "Agenda" })).getByRole("button", { name: /^Plan something/ }));
    const flow = screen.getByRole("region", { name: "Plan something" });
    expect(within(flow).getByRole("button", { name: "Next" })).toBeDisabled();

    fireEvent.change(within(flow).getByRole("textbox", { name: "Goal name" }), { target: { value: "Learn Spanish" } });
    fireEvent.click(within(flow).getByRole("button", { name: "Next" }));
    fireEvent.click(within(flow).getByRole("button", { name: "More days" }));
    fireEvent.click(within(flow).getByRole("button", { name: "Next" }));
    fireEvent.click(within(flow).getByRole("button", { name: "End of the year" }));
    expect(within(flow).getByRole("button", { name: /^What/ })).toHaveTextContent("Learn Spanish");

    fireEvent.click(within(flow).getByRole("button", { name: "Review" }));
    const review = screen.getByRole("region", { name: "Review" });
    expect(within(review).getByText("4× a week · Medium")).toBeInTheDocument();
    expect(within(review).getByText("Dec 31, 2026")).toBeInTheDocument();
    fireEvent.click(within(review).getByRole("button", { name: "Create goal" }));
    expect(screen.getByRole("status")).toHaveTextContent("Learn Spanish created · prototype only");
  });

  it("filters listings by category, swipes their faces, and pins from the heart", () => {
    render(<App />);
    fireEvent.click(tabBar().getByRole("button", { name: "Goals" }));
    const goals = screen.getByRole("region", { name: "Goals" });

    fireEvent.click(within(goals).getByRole("button", { name: "Health" }));
    expect(within(goals).getByRole("article", { name: "Tempo run" })).toBeInTheDocument();
    expect(within(goals).queryByRole("article", { name: "Deep work" })).not.toBeInTheDocument();
    fireEvent.click(within(goals).getByRole("button", { name: "All" }));

    const tempo = within(goals).getByRole("article", { name: "Tempo run" });
    fireEvent.click(within(tempo).getByRole("button", { name: "Show next up" }));
    expect(within(tempo).getByRole("button", { name: "Show next up" })).toHaveAttribute("aria-pressed", "true");
    expect(within(tempo).getByText("Half marathon").closest("[aria-hidden]")).toHaveAttribute("aria-hidden", "false");

    const call = within(goals).getByRole("article", { name: "Call Grandma" });
    fireEvent.click(within(call).getByRole("button", { name: "Pin Call Grandma" }));
    expect(screen.getByRole("status")).toHaveTextContent("Pinned Call Grandma");
    expect(within(call).getByRole("button", { name: "Unpin Call Grandma" })).toHaveAttribute("aria-pressed", "true");

    fireEvent.click(within(tempo).getByRole("button", { name: "Open Tempo run" }));
    const page = screen.getByRole("region", { name: "Tempo run" });
    expect(within(page).getByText("Today · 7:30 AM")).toBeInTheDocument();
    fireEvent.keyDown(within(page).getByRole("button", { name: "Complete Tempo run" }), { key: "Enter" });
    expect(within(page).getByText("Saturday · 8:00 AM")).toBeInTheDocument();
  });

  it("opens a month recap from the journey and keeps finished goals as stamps", () => {
    render(<App />);
    fireEvent.click(tabBar().getByRole("button", { name: "Growth" }));
    const journey = screen.getByRole("region", { name: "Journey" });
    expect(
      within(journey).getByRole("listitem", { name: "Read 12 books, finished Aug 30, 2026" })
    ).toBeInTheDocument();

    fireEvent.click(within(journey).getByRole("button", { name: /^September 2026: / }));
    const month = screen.getByRole("region", { name: "September 2026" });
    expect(within(within(month).getByRole("region", { name: "Highlights" })).getByText("10K under 50")).toBeInTheDocument();
  });

  it("cheers inline from a thread and sends a message", () => {
    render(<App />);
    fireEvent.click(tabBar().getByRole("button", { name: "Community" }));
    fireEvent.click(within(screen.getByRole("region", { name: "Messages" })).getByRole("button", { name: "Sunrise Crew" }));
    const thread = screen.getByRole("region", { name: "Sunrise Crew" });

    const jordan = within(thread).getByRole("listitem", { name: "Jordan: Ship the zine" });
    fireEvent.click(within(jordan).getByRole("button", { name: "Cheer Jordan" }));
    expect(within(jordan).getByRole("button", { name: "Cheer Jordan" })).toHaveAttribute("aria-pressed", "true");
    expect(within(jordan).getByRole("button", { name: "Cheer Jordan" })).toHaveTextContent(/Cheered\s*13/);

    fireEvent.change(within(thread).getByRole("textbox", { name: "Message Sunrise Crew" }), {
      target: { value: "Strong week, all" },
    });
    fireEvent.click(within(thread).getByRole("button", { name: "Send" }));
    expect(within(within(thread).getByRole("list", { name: "Conversation" })).getByText("Strong week, all")).toBeInTheDocument();
  });
});
