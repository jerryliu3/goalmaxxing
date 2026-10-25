"use client";

import { ShelvesCommunity } from "@/features/ux-mobile/concepts/shelves/shelves-community";
import { ShelvesGrowth, WeekStory } from "@/features/ux-mobile/concepts/shelves/shelves-growth";
import { ShelvesDayScreen, ShelvesHome } from "@/features/ux-mobile/concepts/shelves/shelves-home";
import { ShelvesGoalScreen, ShelvesLibrary } from "@/features/ux-mobile/concepts/shelves/shelves-library";
import { NowBar, NowView } from "@/features/ux-mobile/concepts/shelves/shelves-now";
import { PersonScreen } from "@/features/ux-mobile/kit/blocks";
import { MobileApp } from "@/features/ux-mobile/kit/nav";
import type { Route, TabKey } from "@/features/ux-mobile/kit/nav-context";
import type { ConceptProps } from "@/features/ux-mobile/registry";

function renderRoot(tab: TabKey) {
  switch (tab) {
    case "calendar":
      return <ShelvesHome />;
    case "goals":
      return <ShelvesLibrary />;
    case "growth":
      return <ShelvesGrowth />;
    case "social":
      return <ShelvesCommunity />;
  }
}

function renderRoute(route: Route) {
  switch (route.name) {
    case "goal":
      return <ShelvesGoalScreen goalId={route.params.id} />;
    case "day":
      return <ShelvesDayScreen date={route.params.date} />;
    case "person":
      return <PersonScreen personId={route.params.id} />;
    default:
      return null;
  }
}

function renderCover(route: Route) {
  switch (route.name) {
    case "now":
      return <NowView initialId={route.params.id} />;
    case "story":
      return <WeekStory />;
    default:
      return null;
  }
}

export function ShelvesConcept({ tab, onTabChange, compact }: ConceptProps) {
  return (
    <MobileApp
      tab={tab}
      onTabChange={onTabChange}
      checkInPrompt={!compact}
      accessory={<NowBar />}
      renderRoot={renderRoot}
      renderRoute={renderRoute}
      renderCover={renderCover}
    />
  );
}
