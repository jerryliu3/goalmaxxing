import { useState } from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MotionGlobalConfig } from "motion/react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { RecordConcept } from "@/features/ux-mobile/concepts/record/record-app";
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
      <RecordConcept tab={tab} onTabChange={setTab} compact />
    </StudyProvider>
  );
}

function tabBar() {
  return within(screen.getByRole("navigation", { name: "Tabs" }));
}

describe("Record concept", () => {
  it("logs a session through the full-screen flow without sharing by default", async () => {
    render(<App />);
    fireEvent.click(tabBar().getByRole("button", { name: "Log" }));
    const pick = screen.getByRole("region", { name: "Log a session" });
    fireEvent.click(within(pick).getByRole("button", { name: "Tempo run" }));

    const log = screen.getByRole("region", { name: "Log" });
    expect(within(log).getByRole("timer", { name: "Elapsed" })).toHaveTextContent("00:00");
    fireEvent.keyDown(within(log).getByRole("button", { name: "Complete Tempo run" }), { key: "Enter" });

    const summary = screen.getByRole("region", { name: "Summary" });
    expect(within(summary).getByText("Tempo run done")).toBeInTheDocument();
    expect(within(summary).getByText("Not timed")).toBeInTheDocument();
    expect(within(summary).getByText("2 of 3")).toBeInTheDocument();
    expect(within(summary).getByRole("switch", { name: "Share to Community" })).toHaveAttribute("aria-checked", "false");

    fireEvent.click(within(summary).getByRole("button", { name: "Done" }));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Saved to your log"));
    await waitFor(() => expect(screen.queryByRole("region", { name: "Summary" })).not.toBeInTheDocument());
  });

  it("drills from a weekly bar to that week and then to a session", () => {
    render(<App />);
    fireEvent.click(tabBar().getByRole("button", { name: "Growth" }));
    const progress = screen.getByRole("region", { name: "Progress" });
    expect(within(progress).getAllByRole("button", { name: /: \d+ sessions$/ })).toHaveLength(13);

    fireEvent.click(within(progress).getByRole("button", { name: "6M" }));
    expect(within(progress).getAllByRole("button", { name: /: \d+ sessions$/ })).toHaveLength(26);

    fireEvent.click(within(progress).getByRole("button", { name: "This week: 7 sessions" }));
    const week = screen.getByRole("region", { name: "This week" });
    expect(within(week).getByText("7 of 17 sessions")).toBeInTheDocument();

    const tuesday = within(week).getByRole("region", { name: "Tuesday, Oct 20" });
    fireEvent.click(within(tuesday).getByRole("button", { name: "Strength" }));
    expect(within(screen.getByRole("region", { name: "Strength" })).getByText("Missed")).toBeInTheDocument();
  });

  it("gives kudos on the activity feed", () => {
    render(<App />);
    fireEvent.click(tabBar().getByRole("button", { name: "Community" }));
    const card = screen.getByRole("article", { name: "Maya: Yoga" });
    expect(card).toHaveTextContent("4 kudos");

    fireEvent.click(within(card).getByRole("button", { name: "Kudos" }));
    expect(card).toHaveTextContent("5 kudos");
    expect(within(card).getByRole("button", { name: "Kudos" })).toHaveAttribute("aria-pressed", "true");
  });
});
