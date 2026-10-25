import { useState } from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MotionGlobalConfig } from "motion/react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { ShelvesConcept } from "@/features/ux-mobile/concepts/shelves/shelves-app";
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
      <ShelvesConcept tab={tab} onTabChange={setTab} compact />
    </StudyProvider>
  );
}

function tabBar() {
  return within(screen.getByRole("navigation", { name: "Tabs" }));
}

async function pinFromMenu(library: HTMLElement, title: string) {
  fireEvent.contextMenu(within(library).getByRole("button", { name: title }));
  fireEvent.click(screen.getByRole("menuitem", { name: "Pin" }));
  await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
}

describe("Shelves concept", () => {
  it("completes from the Now bar, which moves on to the next session", () => {
    render(<App />);
    const bar = screen.getByRole("region", { name: "Now bar" });
    expect(within(bar).getByRole("button", { name: "Open Tempo run" })).toBeInTheDocument();

    fireEvent.keyDown(within(bar).getByRole("button", { name: "Complete Tempo run" }), { key: "Enter" });
    expect(screen.getByRole("status")).toHaveTextContent("Tempo run done · 8 of 17 this week");
    expect(within(bar).getByRole("button", { name: "Open Launch notes" })).toBeInTheDocument();
  });

  it("expands into the Now view and walks the queue", () => {
    render(<App />);
    fireEvent.click(within(screen.getByRole("region", { name: "Now bar" })).getByRole("button", { name: "Open Tempo run" }));
    const now = screen.getByRole("region", { name: "Now" });
    expect(within(now).getByText("1 of 3")).toBeInTheDocument();

    fireEvent.keyDown(within(now).getByRole("button", { name: "Complete Tempo run" }), { key: "Enter" });
    fireEvent.click(within(now).getByRole("button", { name: "Next: Launch notes" }));
    expect(within(now).getByRole("button", { name: "Complete Launch notes" })).toBeInTheDocument();

    fireEvent.click(within(within(now).getByRole("region", { name: "Up next" })).getByRole("button", { name: "Strength" }));
    expect(within(now).getByRole("button", { name: "Complete Strength" })).toBeInTheDocument();
  });

  it("pins goals to the top of the library, up to four", async () => {
    render(<App />);
    fireEvent.click(tabBar().getByRole("button", { name: "Goals" }));
    const library = screen.getByRole("region", { name: "Library" });
    const order = () => within(library).getAllByRole("button").map((button) => button.textContent);
    expect(order().indexOf("Call Grandma")).toBeGreaterThan(order().indexOf("Read"));

    await pinFromMenu(library, "Call Grandma");
    expect(screen.getByRole("status")).toHaveTextContent("Pinned Call Grandma");
    expect(order().indexOf("Call Grandma")).toBeLessThan(order().indexOf("Read"));

    await pinFromMenu(library, "Read");
    await pinFromMenu(library, "Strength");
    expect(screen.getByRole("status")).toHaveTextContent("Up to 4 pins. Unpin one first.");
  });

  it("taps through the weekly story to the share card", () => {
    render(<App />);
    fireEvent.click(tabBar().getByRole("button", { name: "Growth" }));
    fireEvent.click(screen.getByRole("button", { name: "Play your week" }));
    const story = screen.getByRole("region", { name: "Your week story" });
    expect(within(story).getByText("This week so far")).toBeInTheDocument();
    expect(within(story).getByRole("button", { name: "Previous" })).toBeDisabled();

    fireEvent.click(within(story).getByRole("button", { name: "Next" }));
    expect(within(story).getByText("Deep work")).toBeInTheDocument();
    expect(within(story).getByText("4 sessions since Monday.")).toBeInTheDocument();

    fireEvent.click(within(story).getByRole("button", { name: "Next" }));
    expect(within(story).getByText("Monday")).toBeInTheDocument();
    fireEvent.click(within(story).getByRole("button", { name: "Previous" }));
    expect(within(story).getByText("Deep work")).toBeInTheDocument();

    fireEvent.click(within(story).getByRole("button", { name: "Next" }));
    fireEvent.click(within(story).getByRole("button", { name: "Next" }));
    fireEvent.click(within(story).getByRole("button", { name: "Next" }));
    fireEvent.click(within(story).getByRole("button", { name: "Share card" }));
    expect(screen.getByRole("status")).toHaveTextContent("Share card ready");
  });

  it("blends your week with Maya's and cheers her", () => {
    render(<App />);
    fireEvent.click(tabBar().getByRole("button", { name: "Community" }));
    const blend = screen.getByRole("group", { name: "Blend with Maya" });
    expect(within(blend).getByText("You both showed up on 3 days this week.")).toBeInTheDocument();
    expect(within(blend).getByRole("listitem", { name: "Wednesday: just you" })).toBeInTheDocument();
    expect(within(blend).getByText("16 of 20")).toBeInTheDocument();

    fireEvent.click(within(blend).getByRole("button", { name: "Cheer Maya" }));
    expect(screen.getByRole("status")).toHaveTextContent("You cheered Maya");
    expect(within(blend).getByRole("button", { name: "Cheered" })).toBeDisabled();
  });
});
