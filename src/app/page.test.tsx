import { describe, expect, it, vi } from "vitest";
import MarketingLandingPage from "./page";

vi.mock("@/components/landing/landing-page", () => ({
  LandingPage: () => null,
}));

describe("public root page routing", () => {
  it("renders the static landing page component", () => {
    const element = MarketingLandingPage();
    expect(element).toBeTruthy();
  });
});
