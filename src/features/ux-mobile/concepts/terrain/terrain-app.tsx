"use client";

import { TerrainAgenda } from "@/features/ux-mobile/concepts/terrain/terrain-agenda";
import { TerrainCommunity } from "@/features/ux-mobile/concepts/terrain/terrain-community";
import { TerrainGoals, TerrainTrailScreen } from "@/features/ux-mobile/concepts/terrain/terrain-goals";
import { TerrainGrowth } from "@/features/ux-mobile/concepts/terrain/terrain-growth";
import { PersonScreen, SeasonScreen } from "@/features/ux-mobile/kit/blocks";
import { MobileApp } from "@/features/ux-mobile/kit/nav";
import type { Route, TabKey } from "@/features/ux-mobile/kit/nav-context";
import type { ConceptProps } from "@/features/ux-mobile/registry";

function renderRoot(tab: TabKey) {
  switch (tab) {
    case "calendar":
      return <TerrainAgenda />;
    case "goals":
      return <TerrainGoals />;
    case "growth":
      return <TerrainGrowth />;
    case "social":
      return <TerrainCommunity />;
  }
}

function renderRoute(route: Route) {
  switch (route.name) {
    case "goal":
      return <TerrainTrailScreen goalId={route.params.id} />;
    case "person":
      return <PersonScreen personId={route.params.id} />;
    case "leaderboard":
      return <SeasonScreen />;
    default:
      return null;
  }
}

export function TerrainConcept({ tab, onTabChange, compact }: ConceptProps) {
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
