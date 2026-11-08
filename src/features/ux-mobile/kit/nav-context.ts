"use client";

import { createContext, useContext, type ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import type { AppTab } from "@/components/navigation/tabs";

export type TabKey = AppTab["key"];

export interface Route {
  key: string;
  name: string;
  params: Record<string, string>;
}

export interface MenuItem {
  label: string;
  icon?: LucideIcon;
  destructive?: boolean;
  onSelect: () => void;
}

export interface MenuSpec {
  title?: string;
  preview?: ReactNode;
  items: MenuItem[];
}

export interface MobileNav {
  tab: TabKey;
  selectTab: (tab: TabKey) => void;
  /** Pushes onto the current tab's stack. */
  push: (name: string, params?: Record<string, string>) => void;
  pop: () => void;
  /** Full-screen modal over the tabs, for focused flows. */
  present: (name: string, params?: Record<string, string>) => void;
  dismiss: () => void;
  openSheet: (name: string, params?: Record<string, string>) => void;
  closeSheet: () => void;
  toast: (message: string, undo?: () => void) => void;
  showMenu: (menu: MenuSpec) => void;
}

export const MobileNavContext = createContext<MobileNav | null>(null);

export function useMobileNav() {
  const nav = useContext(MobileNavContext);
  if (!nav) throw new Error("useMobileNav must be used inside MobileApp");
  return nav;
}

export interface ScreenFrame {
  kind: "root" | "push" | "cover";
  back: () => void;
  /** Increments when the active tab is tapped again at its root. */
  scrollSignal: number;
  onScroll?: (top: number, delta: number) => void;
}

export const ScreenFrameContext = createContext<ScreenFrame>({
  kind: "root",
  back: () => {},
  scrollSignal: 0,
});

export function useScreenFrame() {
  return useContext(ScreenFrameContext);
}
