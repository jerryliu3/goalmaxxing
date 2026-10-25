import type { ComponentProps } from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { MOBILE_CONCEPTS } from "@/features/ux-mobile/catalog";
import { MobileIndex } from "@/features/ux-mobile/mobile-index";
import { MOBILE_PRINCIPLES } from "@/features/ux-mobile/principles";
import { MOBILE_CONCEPT_VIEWS } from "@/features/ux-mobile/registry";

vi.mock("next/link", () => ({
  default: ({ children, href, ...props }: ComponentProps<"a"> & { href: string }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

describe("mobile-first study index", () => {
  it("has exactly one app per catalog entry", () => {
    const slugs = MOBILE_CONCEPTS.map((concept) => concept.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    expect(Object.keys(MOBILE_CONCEPT_VIEWS).sort()).toEqual([...slugs].sort());
  });

  it("lists the twelve principles with their tests", () => {
    render(<MobileIndex />);
    const principles = screen.getByRole("region", { name: "Twelve principles" });
    expect(MOBILE_PRINCIPLES).toHaveLength(12);
    expect(within(principles).getAllByRole("listitem")).toHaveLength(12);
    expect(within(principles).getByText(/Test: Can you complete the next session with one thumb/)).toBeInTheDocument();
  });

  it("links every concept, and every concept at the chosen tab", () => {
    render(<MobileIndex />);
    for (const concept of MOBILE_CONCEPTS) {
      expect(screen.getByRole("link", { name: `Open ${concept.name}` })).toHaveAttribute(
        "href",
        `/ux/mobile/${concept.slug}`
      );
    }

    fireEvent.click(screen.getByRole("button", { name: "By tab" }));
    fireEvent.click(screen.getByRole("button", { name: "Growth" }));
    for (const concept of MOBILE_CONCEPTS) {
      expect(screen.getByRole("link", { name: `Open ${concept.name} on Growth` })).toHaveAttribute(
        "href",
        `/ux/mobile/${concept.slug}?tab=growth`
      );
    }
  });
});
