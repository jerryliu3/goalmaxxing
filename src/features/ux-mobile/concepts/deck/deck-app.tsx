"use client";

import { useState } from "react";
import { DeckAgenda } from "@/features/ux-mobile/concepts/deck/deck-agenda";
import { DeckCommunity } from "@/features/ux-mobile/concepts/deck/deck-community";
import { DeckGoals, DeckGoalScreen } from "@/features/ux-mobile/concepts/deck/deck-goals";
import { DeckGrowth, DeckStoryViewer } from "@/features/ux-mobile/concepts/deck/deck-growth";
import { PersonScreen } from "@/features/ux-mobile/kit/blocks";
import { MobileApp } from "@/features/ux-mobile/kit/nav";
import type { Route, TabKey } from "@/features/ux-mobile/kit/nav-context";
import type { ConceptProps } from "@/features/ux-mobile/registry";

function renderRoute(route: Route) {
  switch (route.name) {
    case "goal":
      return <DeckGoalScreen goalId={route.params.id} />;
    case "person":
      return <PersonScreen personId={route.params.id} />;
    default:
      return null;
  }
}

export function DeckConcept({ tab, onTabChange, compact }: ConceptProps) {
  const [seen, setSeen] = useState<string[]>([]);
  const markSeen = (id: string) => setSeen((current) => (current.includes(id) ? current : [...current, id]));

  const renderRoot = (root: TabKey) => {
    switch (root) {
      case "calendar":
        return <DeckAgenda />;
      case "goals":
        return <DeckGoals />;
      case "growth":
        return <DeckGrowth seen={seen} onSeen={markSeen} />;
      case "social":
        return <DeckCommunity />;
    }
  };

  return (
    <MobileApp
      tab={tab}
      onTabChange={onTabChange}
      checkInPrompt={!compact}
      renderRoot={renderRoot}
      renderRoute={renderRoute}
      renderCover={(route) =>
        route.name === "story" ? <DeckStoryViewer initialId={route.params.id} onSeen={markSeen} /> : null
      }
    />
  );
}
