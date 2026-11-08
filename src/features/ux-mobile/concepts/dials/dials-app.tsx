"use client";

import type { ReactNode } from "react";
import { CalendarCheck, CirclePlus, Plus, Sparkles, Sunrise } from "lucide-react";
import { DialScreen, DialsAgenda, type DialKind } from "@/features/ux-mobile/concepts/dials/dials-agenda";
import { DialsCommunity } from "@/features/ux-mobile/concepts/dials/dials-community";
import { DashboardProvider, DashboardSheet } from "@/features/ux-mobile/concepts/dials/dials-dashboard";
import { DialsGoalScreen, DialsGoals } from "@/features/ux-mobile/concepts/dials/dials-goals";
import { DialsGrowth, TrendScreen, type TrendKey } from "@/features/ux-mobile/concepts/dials/dials-growth";
import { PersonScreen, SeasonScreen, sessionTiming } from "@/features/ux-mobile/kit/blocks";
import { MobileApp } from "@/features/ux-mobile/kit/nav";
import { useMobileNav, type Route, type TabKey } from "@/features/ux-mobile/kit/nav-context";
import { ListGroup, ListRow } from "@/features/ux-mobile/kit/primitives";
import { Sheet } from "@/features/ux-mobile/kit/sheet";
import { nextSession } from "@/features/ux-mobile/model";
import type { ConceptProps } from "@/features/ux-mobile/registry";
import { useStudy } from "@/features/ux-mobile/study-state";

function renderRoot(tab: TabKey) {
  switch (tab) {
    case "calendar":
      return <DialsAgenda />;
    case "goals":
      return <DialsGoals />;
    case "growth":
      return <DialsGrowth />;
    case "social":
      return <DialsCommunity />;
  }
}

function renderRoute(route: Route) {
  switch (route.name) {
    case "dial":
      return <DialScreen kind={route.params.kind as DialKind} />;
    case "goal":
      return <DialsGoalScreen goalId={route.params.id} />;
    case "trend":
      return <TrendScreen metric={route.params.metric as TrendKey} />;
    case "person":
      return <PersonScreen personId={route.params.id} />;
    case "leaderboard":
      return <SeasonScreen />;
    default:
      return null;
  }
}

function renderSheet(route: Route) {
  if (route.name === "actions") return <ActionsSheet />;
  if (route.name === "dashboard") return <DashboardSheet />;
  return undefined;
}

/** The center action: one place to start anything, as a short list rather than a menu of tabs. */
function ActionsSheet() {
  const { state } = useStudy();
  const nav = useMobileNav();
  const next = nextSession(state);
  return (
    <Sheet title="Add" detents={["medium"]}>
      <ListGroup className="mx-0 mt-1 bg-muted/50">
        {next ? (
          <ListRow
            leading={
              <ActionIcon>
                <CalendarCheck className="size-5" aria-hidden />
              </ActionIcon>
            }
            title="Log a session"
            subtitle={`${next.goal.title} · ${sessionTiming(next)}`}
            onPress={() => nav.openSheet("session", { id: next.id })}
          />
        ) : null}
        <ListRow
          leading={
            <ActionIcon>
              <CirclePlus className="size-5" aria-hidden />
            </ActionIcon>
          }
          title="New goal"
          onPress={() => nav.openSheet("new-goal")}
        />
        <ListRow
          leading={
            <ActionIcon>
              <Sunrise className="size-5" aria-hidden />
            </ActionIcon>
          }
          title="Check in"
          subtitle="Replay today's check-in"
          onPress={() => nav.openSheet("check-in")}
        />
        <ListRow
          leading={
            <ActionIcon>
              <Sparkles className="size-5" aria-hidden />
            </ActionIcon>
          }
          title="Ask coach"
          onPress={() => nav.openSheet("coach")}
        />
      </ListGroup>
    </Sheet>
  );
}

function ActionIcon({ children }: { children: ReactNode }) {
  return <span className="grid size-10 place-items-center rounded-full bg-muted">{children}</span>;
}

export function DialsConcept({ tab, onTabChange, compact }: ConceptProps) {
  return (
    <DashboardProvider>
      <MobileApp
        tab={tab}
        onTabChange={onTabChange}
        checkInPrompt={!compact}
        tabBar={{ variant: "center", center: { label: "Add", icon: Plus, onPress: (nav) => nav.openSheet("actions") } }}
        renderRoot={renderRoot}
        renderRoute={renderRoute}
        renderSheet={renderSheet}
      />
    </DashboardProvider>
  );
}
