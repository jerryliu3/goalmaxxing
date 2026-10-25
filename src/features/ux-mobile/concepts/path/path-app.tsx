"use client";

import { SeasonScreen } from "@/features/ux-mobile/kit/blocks";
import { MobileApp } from "@/features/ux-mobile/kit/nav";
import type { Route, TabKey } from "@/features/ux-mobile/kit/nav-context";
import { PathAgenda } from "@/features/ux-mobile/concepts/path/path-agenda";
import { PathCommunity } from "@/features/ux-mobile/concepts/path/path-community";
import { PathGoals, PathGuidebook } from "@/features/ux-mobile/concepts/path/path-goals";
import { PathGrowth } from "@/features/ux-mobile/concepts/path/path-growth";
import { PathWeekRecap } from "@/features/ux-mobile/concepts/path/path-week";
import type { ConceptProps } from "@/features/ux-mobile/registry";

function renderRoot(tab: TabKey) {
  switch (tab) {
    case "calendar":
      return <PathAgenda />;
    case "goals":
      return <PathGoals />;
    case "growth":
      return <PathGrowth />;
    case "social":
      return <PathCommunity />;
  }
}

function renderRoute(route: Route) {
  switch (route.name) {
    case "goal":
      return <PathGuidebook goalId={route.params.id} />;
    case "week":
      return <PathWeekRecap />;
    case "leaderboard":
      return <SeasonScreen />;
    default:
      return null;
  }
}

export function PathConcept({ tab, onTabChange, compact }: ConceptProps) {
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
