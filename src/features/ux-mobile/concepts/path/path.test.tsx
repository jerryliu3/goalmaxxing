import { useState } from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { MotionGlobalConfig } from "motion/react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { PathConcept } from "@/features/ux-mobile/concepts/path/path-app";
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
      <PathConcept tab={tab} onTabChange={setTab} compact />
    </StudyProvider>
  );
}

function tabButton(name: string) {
  return within(screen.getByRole("navigation", { name: "Tabs" })).getByRole("button", { name });
}

describe("Path concept", () => {
  it("completes the next session from its node card and keeps the node on the path", () => {
    render(<App />);
    expect(screen.getByText("Next")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /^Tempo run, 7:30 AM/ }));
    const card = screen.getByRole("group", { name: "Tempo run details" });
    fireEvent.keyDown(within(card).getByRole("button", { name: "Complete Tempo run" }), { key: "Enter" });

    expect(screen.getByRole("status")).toHaveTextContent("Tempo run done · 8 of 17 this week");
    expect(within(card).getByRole("button", { name: "Undo Tempo run" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Tempo run, 7:30 AM · Done/ })).toBeInTheDocument();
  });

  it("reroutes the missed Strength session as a staged change", () => {
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Strength, Missed Tuesday" }));
    const card = screen.getByRole("group", { name: "Strength details" });
    fireEvent.click(within(card).getByRole("button", { name: "Sunday · 10:00 AM" }));

    expect(screen.getByRole("region", { name: "Staged changes" })).toHaveTextContent("1 change not saved");
    expect(screen.queryByRole("button", { name: "Strength, Missed Tuesday" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Strength, Sunday · 10:00 AM · not saved" })).toBeInTheDocument();
  });

  it("opens the status chips' panels in place", () => {
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "3 left today" }));
    const left = screen.getByRole("group", { name: "Left today" });
    expect(within(left).getByText("Tempo run")).toBeInTheDocument();
    expect(within(left).getByText("Launch notes")).toBeInTheDocument();
    expect(within(left).getByText("Read")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Level 14" }));
    expect(screen.queryByRole("group", { name: "Left today" })).not.toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Level" })).toHaveTextContent("460 XP to Level 15");
  });

  it("keeps the open guidebook when switching tabs", () => {
    render(<App />);
    fireEvent.click(tabButton("Goals"));
    fireEvent.click(screen.getByRole("button", { name: "Tempo run guidebook" }));
    const guidebook = screen.getByRole("region", { name: "Tempo run" });
    expect(within(guidebook).getByText("Half marathon")).toBeInTheDocument();

    fireEvent.click(tabButton("Community"));
    const quest = screen.getByRole("group", { name: "Friends quest with Maya" });
    expect(within(quest).getByRole("img", { name: "16 of 20 sessions together" })).toBeInTheDocument();
    expect(quest).toHaveTextContent("4 to go");
    fireEvent.click(tabButton("Goals"));
    expect(screen.getByRole("region", { name: "Tempo run" })).toBeInTheDocument();
  });
});
