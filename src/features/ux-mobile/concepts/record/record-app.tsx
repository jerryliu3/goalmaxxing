"use client";

import { CircleDot } from "lucide-react";
import { RecordAgenda } from "@/features/ux-mobile/concepts/record/record-agenda";
import { RecordCommunity } from "@/features/ux-mobile/concepts/record/record-community";
import { RecordGoalScreen, RecordGoals } from "@/features/ux-mobile/concepts/record/record-goals";
import { RecordGrowth, RecordSessionScreen, RecordWeekScreen } from "@/features/ux-mobile/concepts/record/record-growth";
import { LogFlow } from "@/features/ux-mobile/concepts/record/record-log";
import { PersonScreen } from "@/features/ux-mobile/kit/blocks";
import { MobileApp } from "@/features/ux-mobile/kit/nav";
import type { Route, TabKey } from "@/features/ux-mobile/kit/nav-context";
import type { ConceptProps } from "@/features/ux-mobile/registry";

function renderRoot(tab: TabKey) {
  switch (tab) {
    case "calendar":
      return <RecordAgenda />;
    case "goals":
      return <RecordGoals />;
    case "growth":
      return <RecordGrowth />;
    case "social":
      return <RecordCommunity />;
  }
}

function renderRoute(route: Route) {
  switch (route.name) {
    case "goal":
      return <RecordGoalScreen goalId={route.params.id} />;
    case "week":
      return <RecordWeekScreen start={route.params.start} />;
    case "session":
      return <RecordSessionScreen id={route.params.id} date={route.params.date} />;
    case "person":
      return <PersonScreen personId={route.params.id} />;
    default:
      return null;
  }
}

function renderCover(route: Route) {
  return route.name === "log" ? <LogFlow /> : null;
}

export function RecordConcept({ tab, onTabChange, compact }: ConceptProps) {
  return (
    <MobileApp
      tab={tab}
      onTabChange={onTabChange}
      checkInPrompt={!compact}
      tabBar={{ variant: "center", center: { label: "Log", icon: CircleDot, onPress: (nav) => nav.present("log") } }}
      renderRoot={renderRoot}
      renderRoute={renderRoute}
      renderCover={renderCover}
    />
  );
}
