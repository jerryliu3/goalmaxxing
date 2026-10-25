import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Mobile-first study · Goalmaxxing",
  description:
    "Ten phone-first app concepts for Agenda, Goals, Growth and Community, with real stacks, sheets, gestures and charts.",
  robots: { index: false, follow: false },
};

export default function MobileStudyLayout({ children }: { children: ReactNode }) {
  return children;
}
