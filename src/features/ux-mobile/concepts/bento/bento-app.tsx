"use client";

import { BentoChallengesScreen, BentoSharing } from "@/features/ux-mobile/concepts/bento/bento-community";
import { BentoTodayScreen, BentoWeekScreen } from "@/features/ux-mobile/concepts/bento/bento-details";
import { BentoGoalScreen, BentoGoals } from "@/features/ux-mobile/concepts/bento/bento-goals";
import { BentoGrowth, BentoTrendScreen } from "@/features/ux-mobile/concepts/bento/bento-growth";
import { BentoSummary } from "@/features/ux-mobile/concepts/bento/bento-summary";
import { PersonScreen } from "@/features/ux-mobile/kit/blocks";
import { MobileApp } from "@/features/ux-mobile/kit/nav";
import type { Route, TabKey } from "@/features/ux-mobile/kit/nav-context";
import type { ConceptProps } from "@/features/ux-mobile/registry";

function renderRoot(tab: TabKey) {
  switch (tab) {
    case "calendar":
      return <BentoSummary />;
    case "goals":
      return <BentoGoals />;
    case "growth":
      return <BentoGrowth />;
    case "social":
      return <BentoSharing />;
  }
}

function renderRoute(route: Route) {
  switch (route.name) {
    case "today":
      return <BentoTodayScreen />;
    case "week":
      return <BentoWeekScreen />;
    case "goal":
      return <BentoGoalScreen goalId={route.params.id} />;
    case "trend":
      return <BentoTrendScreen trendKey={route.params.key} />;
    case "person":
      return <PersonScreen personId={route.params.id} />;
    case "challenges":
      return <BentoChallengesScreen />;
    default:
      return null;
  }
}

export function BentoConcept({ tab, onTabChange, compact }: ConceptProps) {
  return (
    <MobileApp
      tab={tab}
      onTabChange={onTabChange}
      checkInPrompt={!compact}
      renderRoot={renderRoot}
      renderRoute={renderRoute}
    />
  );
}
