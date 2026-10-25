"use client";

import { TimelineAgenda } from "@/features/ux-mobile/concepts/timeline/timeline-agenda";
import { TimelineCommunity } from "@/features/ux-mobile/concepts/timeline/timeline-community";
import { TimelineGoals, TimelineGoalScreen } from "@/features/ux-mobile/concepts/timeline/timeline-goals";
import { TimelineGrowth } from "@/features/ux-mobile/concepts/timeline/timeline-growth";
import { PersonScreen } from "@/features/ux-mobile/kit/blocks";
import { MobileApp } from "@/features/ux-mobile/kit/nav";
import type { Route, TabKey } from "@/features/ux-mobile/kit/nav-context";
import type { ConceptProps } from "@/features/ux-mobile/registry";

function renderRoot(root: TabKey) {
  switch (root) {
    case "calendar":
      return <TimelineAgenda />;
    case "goals":
      return <TimelineGoals />;
    case "growth":
      return <TimelineGrowth />;
    case "social":
      return <TimelineCommunity />;
  }
}

function renderRoute(route: Route) {
  switch (route.name) {
    case "goal":
      return <TimelineGoalScreen goalId={route.params.id} />;
    case "person":
      return <PersonScreen personId={route.params.id} />;
    default:
      return null;
  }
}

export function TimelineConcept({ tab, onTabChange, compact }: ConceptProps) {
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
