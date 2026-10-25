"use client";

import { ItineraryAgenda, ItinerarySessionScreen } from "@/features/ux-mobile/concepts/itinerary/itinerary-agenda";
import { ItineraryCommunity, ItineraryThreadScreen } from "@/features/ux-mobile/concepts/itinerary/itinerary-community";
import { ItineraryGoalScreen, ItineraryGoals } from "@/features/ux-mobile/concepts/itinerary/itinerary-goals";
import { ItineraryGrowth, ItineraryMonthScreen } from "@/features/ux-mobile/concepts/itinerary/itinerary-growth";
import { PlanFlow } from "@/features/ux-mobile/concepts/itinerary/itinerary-plan";
import { PersonScreen } from "@/features/ux-mobile/kit/blocks";
import { MobileApp } from "@/features/ux-mobile/kit/nav";
import type { Route, TabKey } from "@/features/ux-mobile/kit/nav-context";
import type { ConceptProps } from "@/features/ux-mobile/registry";

function renderRoot(tab: TabKey) {
  switch (tab) {
    case "calendar":
      return <ItineraryAgenda />;
    case "goals":
      return <ItineraryGoals />;
    case "growth":
      return <ItineraryGrowth />;
    case "social":
      return <ItineraryCommunity />;
  }
}

function renderRoute(route: Route) {
  switch (route.name) {
    case "session":
      return <ItinerarySessionScreen id={route.params.id} />;
    case "goal":
      return <ItineraryGoalScreen goalId={route.params.id} />;
    case "month":
      return <ItineraryMonthScreen month={route.params.month} />;
    case "thread":
      return <ItineraryThreadScreen threadId={route.params.id} />;
    case "person":
      return <PersonScreen personId={route.params.id} />;
    default:
      return null;
  }
}

function renderCover(route: Route) {
  return route.name === "plan" ? <PlanFlow /> : null;
}

export function ItineraryConcept({ tab, onTabChange, compact }: ConceptProps) {
  return (
    <MobileApp
      tab={tab}
      onTabChange={onTabChange}
      checkInPrompt={!compact}
      renderRoot={renderRoot}
      renderRoute={renderRoute}
      renderCover={renderCover}
    />
  );
}
