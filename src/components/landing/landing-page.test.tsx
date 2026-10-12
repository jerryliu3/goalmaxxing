import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LandingPage } from "@/components/landing/landing-page";

vi.mock("motion/react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("motion/react")>();
  return {
    ...actual,
    useReducedMotion: () => true,
  };
});

afterEach(cleanup);

function primaryCtaLinks() {
  return [
    ...screen.getAllByRole("link", { name: "Create account" }),
    screen.getByRole("link", { name: /go to app/i }),
  ];
}

describe("LandingPage", () => {
  it("exposes a visual style picker on marketing chrome", () => {
    render(<LandingPage />);

    expect(screen.getByRole("combobox", { name: "Visual style" })).toBeInTheDocument();
  });

  it("places the climb chapter after Inside Goalmaxxing", () => {
    render(<LandingPage />);

    expect(screen.getByText("Inside Goalmaxxing")).toBeInTheDocument();
    expect(screen.getByTestId("landing-wow-chapter")).toBeInTheDocument();
    expect(screen.getByText("Intuitive goal setup")).toBeInTheDocument();
    expect(screen.getAllByTestId("landing-try-me").length).toBeGreaterThan(0);
  });

  it("does not create a page scroll container that would unstick the climb", () => {
    const { container } = render(<LandingPage />);
    const root = container.firstElementChild as HTMLElement;

    expect(root.className).not.toMatch(/overflow-x-hidden/);
    expect(root.className).toMatch(/overflow-x-clip/);
  });

  it("keeps Create account on the first header row and the style picker on its own row", () => {
    render(<LandingPage />);

    const header = screen.getByRole("banner");
    const signup = within(header).getByRole("link", { name: "Create account" });
    const styleRow = within(header).getByRole("combobox", { name: "Visual style" }).closest("[data-landing-style]");

    expect(signup).toBeInTheDocument();
    expect(styleRow).toHaveClass("order-last", "w-full");
    expect(screen.getByText(/Your plan, your goals/)).not.toHaveClass("whitespace-nowrap");
  });

  it("keeps filled primary CTAs instead of outline grey", () => {
    render(<LandingPage />);

    for (const link of primaryCtaLinks()) {
      expect(link.className).toContain("bg-primary");
      expect(link.className).toContain("text-primary-foreground");
      expect(link.className).not.toContain("dark:bg-input");
    }
  });
});
