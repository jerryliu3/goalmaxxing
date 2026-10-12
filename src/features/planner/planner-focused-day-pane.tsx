import { format, parse } from "date-fns";
import { useMemo, useState } from "react";
import Link from "next/link";
import {
  getEntryGoalFirstTitleWithTime,
  getEntrySubtitle,
  isEntryCredited,
} from "@/features/planner/calendar-format";
import { planUnscheduledLedgerControlMode } from "@/features/planner/completion-entry-dispatch";
import { useUnscheduledDraftMove } from "@/features/planner/unscheduled-draft-move";
import {
  PlanLedgerCompletionControl,
  type PlanLedgerCompletionMode,
} from "@/features/planner/plan-ledger-completion-control";
import type {
  PlannerCompletionFactMarker,
  PlannerDayDetailEntry,
} from "@/features/planner/calendar-surface.types";
import { PlanDayUnplannedPanel } from "@/features/planner/plan-day-unplanned-panel";
import {
  placedGoalIdsForDay,
  selectVisibleUnplannedGoals,
} from "@/features/planner/plan-day-unplanned";
import { PlanDaySection } from "@/features/planner/plan-day-section";
import { CalendarPartnerChip } from "@/features/planner/calendar-partner-chip";
import { DuoLaneIdentity } from "@/features/social/duo/duo-lanes";
import type { DuoLaneSubject } from "@cadence/shared/social/duo";
import { PlannerDayEntriesPanel } from "@/features/planner/planner-day-entries-panel";
import { PlannerTasksPanel, PlannerTasksPrefetch } from "@/features/tasks/planner-tasks-panel";
import {
  planAgendaDayNumberClass,
  planLedgerTitleClass,
} from "@/features/planner/calendar-day-chrome";
import { PLAN_MORPH_CLASS, planDayViewTransitionName } from "@/features/planner/plan-view-transition";
import { ChecklistPastPanels } from "@/features/today/checklist-past-panels";
import type { PlanDayChecklistModel } from "@/features/planner/use-plan-day-checklist-model";
import type { Goal } from "@/lib/goals/types";
import type { OptimisticCompletionFacts } from "@/lib/planner/optimistic-completion-facts";
import { CompletionTitle } from "@/components/ui/completion-title";
import { panelClass } from "@/components/ui/panel";
import { cn } from "@/lib/utils";

interface PlannerFocusedDayPaneProps {
  day: string;
  entries: PlannerDayDetailEntry[];
  completionFactMarkers: PlannerCompletionFactMarker[];
  mutationLoadingKey: string | null;
  optimisticCompletionFacts?: OptimisticCompletionFacts;
  asOfDate: string | null;
  canMutatePlanItems: boolean;
  canMutateEntryOnDay: (entry: PlannerDayDetailEntry, day: string | null) => boolean;
  onEntryOpen: (entryKey: string) => void;
  onToggleCompletion: (
    entry: PlannerDayDetailEntry,
    day: string,
    sourceElement?: HTMLButtonElement
  ) => void;
  onEntryPointerStart: (immovable: boolean) => void;
  onEntryPointerEnd: () => void;
  hideTasks?: boolean;
  /** Only the day's scheduled sessions: no unscheduled, upcoming, ended, or archived goals. */
  scheduledOnly?: boolean;
  titleAs?: "h2" | "p";
  showDayHeading?: boolean;
  shareDayTransition?: boolean;
  showGoalColorEdge?: boolean;
  selectedEntryKey?: string | null;
  dayChecklist?: PlanDayChecklistModel | null;
  partnerLabel?: string | null;
  viewerSubject?: DuoLaneSubject | null;
  partnerSubject?: DuoLaneSubject | null;
  splitPartnerChecklist?: boolean;
  onConfirmDraftMove?: (entry: PlannerDayDetailEntry, day: string) => void;
  onCancelDraftMove?: (entry: PlannerDayDetailEntry, day: string) => void;
  onClearSelectedEntry?: () => void;
}

export function PlannerFocusedDayPane({
  day,
  entries,
  completionFactMarkers,
  mutationLoadingKey,
  optimisticCompletionFacts,
  asOfDate,
  canMutatePlanItems,
  canMutateEntryOnDay,
  onEntryOpen,
  onToggleCompletion,
  onEntryPointerStart,
  onEntryPointerEnd,
  hideTasks = false,
  scheduledOnly = false,
  titleAs = "p",
  showDayHeading = true,
  shareDayTransition = false,
  showGoalColorEdge = false,
  selectedEntryKey = null,
  dayChecklist = null,
  partnerLabel = null,
  viewerSubject = null,
  partnerSubject = null,
  splitPartnerChecklist = false,
  onConfirmDraftMove,
  onCancelDraftMove,
  onClearSelectedEntry,
}: PlannerFocusedDayPaneProps) {
  const TitleTag = titleAs;
  const draftMove = useUnscheduledDraftMove();
  const [taskCount, setTaskCount] = useState(0);
  const selectedTaskId = selectedEntryKey?.startsWith("task:") ? selectedEntryKey.slice(5) : null;
  const visibleEntries = useMemo(() => entries.filter((entry) => entry.entryKind !== "task"), [entries]);
  const unscheduledCount = useMemo(() => {
    if (!dayChecklist) {
      return 0;
    }
    if (dayChecklist.loading && (dayChecklist.data?.goals.length ?? 0) === 0) {
      return 0;
    }
    return selectVisibleUnplannedGoals({
      goals: dayChecklist.listModel.completableGoals ?? [],
      placedGoalIds: placedGoalIdsForDay(visibleEntries),
      viewDate: day,
      visibleGoalIds: dayChecklist.visibleGoalIds,
    }).length;
  }, [day, dayChecklist, visibleEntries]);
  const visibleMarkers = completionFactMarkers;
  const viewerMarkers = useMemo(
    () => visibleMarkers.filter((marker) => marker.owner !== "partner"),
    [visibleMarkers]
  );
  const partnerMarkers = useMemo(
    () => visibleMarkers.filter((marker) => marker.owner === "partner"),
    [visibleMarkers]
  );
  const renderSupplementalGoal = (goal: Goal, options?: { archived?: boolean; key?: string }) => {
    if (!dayChecklist) {
      return null;
    }
    const completed = Boolean(
      dayChecklist.listModel.presentationByGoalId.get(goal.id)?.exactDateCompleted
    );
    const archived = options?.archived ?? false;
    const sessionReadiness = archived
      ? "awaiting_sessions"
      : (draftMove?.sessionReadinessForGoal(goal.id, day) ?? "ready");
    const completionMode: PlanLedgerCompletionMode = planUnscheduledLedgerControlMode({
      currentlyCredited: completed,
      selectedDate: day,
      asOfDate,
      canMoveScheduledSession: Boolean(
        !completed && !archived && draftMove?.canMoveGoalToDate(goal.id, day)
      ),
      sessionReadiness,
    });
    const firstPlannedDate =
      !archived && !completed
        ? (draftMove?.firstPlannedDateForGoal(goal.id) ?? null)
        : null;
    return (
      <div
        key={options?.key ?? goal.id}
        className="flex items-center gap-3 py-3"
        data-plan-work-row="ledger"
      >
        <PlanLedgerCompletionControl
          completed={completed}
          pending={
            dayChecklist.savingGoalId === goal.id ||
            draftMove?.movingGoalId === goal.id ||
            sessionReadiness === "loading"
          }
          mode={completionMode}
          label={goal.title}
          disabled={archived}
          onToggle={(sourceElement) => {
            if (completionMode === "move") {
              void draftMove?.moveGoalToDate(goal, day);
              return;
            }
            void dayChecklist.toggleCompletion(goal, sourceElement);
          }}
        />
        <Link
          href={`/goals/${goal.id}`}
          className={cn(planLedgerTitleClass, "min-w-0 flex-1 hover:underline")}
        >
          <CompletionTitle completed={completed}>{goal.title}</CompletionTitle>
          {firstPlannedDate ? (
            <span className="mt-0.5 block text-xs font-normal text-muted-foreground">
              First planned {firstPlannedDate}
            </span>
          ) : null}
        </Link>
      </div>
    );
  };

  return (
    <div
      className={cn(
        "space-y-3",
        // Never clip the aside: expanded session editors/portaled progress cards
        // must grow the checklist height and scroll with the page.
        !shareDayTransition && "overflow-x-hidden",
        // Day view is the same checklist as the Week/Month side pane, so it sits on the
        // same panel; the week row's selected-day ring morphs into it.
        shareDayTransition &&
          cn(PLAN_MORPH_CLASS, "min-h-[34rem] p-4 md:p-5", panelClass)
      )}
      data-testid="plan-day-pane"
      data-plan-day={day}
      style={
        shareDayTransition
          ? {
              viewTransitionName: planDayViewTransitionName(day),
              minHeight: "max(34rem, var(--plan-day-canvas-height, 0px))",
            }
          : undefined
      }
    >
      {showDayHeading ? (
        <div className="border-b border-border pb-3">
          <p className="type-eyebrow text-[11px] text-muted-foreground">
            Day
          </p>
          <TitleTag className="type-title mt-1 text-xl tracking-tight">
            {format(parse(day, "yyyy-MM-dd", new Date()), "EEEE, MMM d")}
          </TitleTag>
        </div>
      ) : null}
      {/*
        Mirrors the week row's weekday/number treatment so the day view is a real
        endpoint for the morph rather than a synthesised one, and gives the focused
        day the same date affordance the zoom concept shows at its day level.
      */}
      {shareDayTransition ? (
        <div className="w-14 shrink-0 px-1">
          <span
            data-plan-weekday="true"
            className="block type-eyebrow text-[11px] text-muted-foreground"
          >
            {format(parse(day, "yyyy-MM-dd", new Date()), "EEE")}
          </span>
          <span
            data-plan-day-number="true"
            className={cn(
              "font-display",
              planAgendaDayNumberClass({
                isToday: asOfDate === day,
                isSelected: true,
              })
            )}
          >
            {format(parse(day, "yyyy-MM-dd", new Date()), "d")}
          </span>
        </div>
      ) : null}
      <div
        className={
          splitPartnerChecklist
            ? "md:grid md:grid-cols-2 md:items-start md:gap-8"
            : undefined
        }
      >
        <div
          className="space-y-3"
          data-testid={splitPartnerChecklist ? "plan-day-viewer-checklist" : undefined}
        >
          {splitPartnerChecklist && viewerSubject ? (
            <DuoLaneIdentity subject={viewerSubject} className="mb-1 px-0" />
          ) : null}
          <PlanDaySection
            key={`${day}-planned`}
            title="Scheduled goals"
            count={
              visibleEntries.length +
              (splitPartnerChecklist ? viewerMarkers.length : visibleMarkers.length)
            }
            onOpenChange={(open) => {
              if (
                !open &&
                selectedEntryKey &&
                visibleEntries.some((entry) => entry.key === selectedEntryKey)
              ) {
                onClearSelectedEntry?.();
              }
            }}
          >
            <PlannerDayEntriesPanel
              day={day}
              entries={visibleEntries}
              completionFactMarkers={
                splitPartnerChecklist ? viewerMarkers : visibleMarkers
              }
              mutationLoadingKey={mutationLoadingKey}
              optimisticCompletionFacts={optimisticCompletionFacts}
              asOfDate={asOfDate}
              canMutatePlanItems={canMutatePlanItems}
              canMutateEntryOnDay={canMutateEntryOnDay}
              getEntryDisplayTitle={getEntryGoalFirstTitleWithTime}
              getEntrySubtitle={getEntrySubtitle}
              isEntryCredited={isEntryCredited}
              onEntryOpen={onEntryOpen}
              onToggleCompletion={(entry, selectedDay, sourceElement) => {
                if (!canMutateEntryOnDay(entry, selectedDay)) {
                  return;
                }
                onToggleCompletion(entry, selectedDay, sourceElement);
              }}
              onEntryPointerStart={onEntryPointerStart}
              onEntryPointerEnd={onEntryPointerEnd}
              density="expanded"
              showGoalColorEdge={showGoalColorEdge}
              selectedEntryKey={selectedEntryKey}
              shareEntryTransition={shareDayTransition}
              onConfirmDraftMove={onConfirmDraftMove}
              onCancelDraftMove={onCancelDraftMove}
            />
            {splitPartnerChecklist
              ? partnerMarkers.map((marker) => (
                  <div key={`mobile-partner-${marker.key}`} className="md:hidden">
                    <CalendarPartnerChip
                      title={marker.goalTitle}
                      completed
                      density="expanded"
                      description="Partner marked this done."
                    />
                  </div>
                ))
              : null}
          </PlanDaySection>
          {scheduledOnly ? null : (
            <PlanDaySection
              key={`${day}-unplanned`}
              title="Unscheduled goals"
              count={unscheduledCount}
              defaultOpen={false}
            >
              <PlanDayUnplannedPanel
                day={day}
                placedEntries={visibleEntries}
                checklist={dayChecklist}
              />
            </PlanDaySection>
          )}
          {hideTasks ? null : (
            <>
              <PlannerTasksPrefetch scheduledDate={day} onCountChange={setTaskCount} />
              <PlanDaySection key={`${day}-tasks`} title="One time tasks" count={taskCount} defaultOpen={false} revealKey={selectedTaskId}>
                <PlannerTasksPanel
                  key={day}
                  selectedTaskId={selectedTaskId}
                  title="One time tasks"
                  description={null}
                  scheduledDate={day}
                  asOfDate={asOfDate}
                  allowCreate
                  allowDrag
                  allowDelete
                  hideWhenEmpty={false}
                  chrome="plain"
                  onCountChange={setTaskCount}
                />
              </PlanDaySection>
            </>
          )}
          {dayChecklist &&
          !scheduledOnly &&
          (dayChecklist.filters.showUpcomingGoals ||
            dayChecklist.filters.showEndedGoals ||
            dayChecklist.filters.showArchivedGoals) ? (
            <ChecklistPastPanels
              upcoming={dayChecklist.listModel.upcoming}
              pastGoals={dayChecklist.listModel.pastGoals}
              archivedGoals={dayChecklist.listModel.archivedGoals}
              showUpcoming={dayChecklist.filters.showUpcomingGoals}
              showEnded={dayChecklist.filters.showEndedGoals}
              showArchived={dayChecklist.filters.showArchivedGoals}
              upcomingOpen={dayChecklist.filters.upcomingOpen}
              pastPanelOpen={dayChecklist.filters.pastPanelOpen}
              archiveOpen={dayChecklist.filters.archiveOpen}
              onUpcomingOpenChange={dayChecklist.filters.setUpcomingOpen}
              onPastPanelOpenChange={dayChecklist.filters.setPastPanelOpen}
              onArchiveOpenChange={dayChecklist.filters.setArchiveOpen}
              renderGoal={renderSupplementalGoal}
            />
          ) : null}
        </div>
        {splitPartnerChecklist ? (
          <div
            className="hidden min-w-0 md:block"
            data-testid="plan-day-partner-checklist"
          >
            <div className="mb-3">
              {partnerSubject ? (
                <DuoLaneIdentity subject={partnerSubject} className="px-0" />
              ) : (
                <p className="type-eyebrow text-sm text-muted-foreground">
                  {partnerLabel ?? "Partner"}
                </p>
              )}
            </div>
            <PlanDaySection
              key={`${day}-partner-planned`}
              title="Scheduled goals"
              count={partnerMarkers.length}
            >
              {partnerMarkers.length > 0 ? (
                partnerMarkers.map((marker) => (
                  <CalendarPartnerChip
                    key={`desktop-partner-${marker.key}`}
                    title={marker.goalTitle}
                    completed
                    density="expanded"
                    description="Partner marked this done."
                  />
                ))
              ) : (
                <p className="py-3 text-sm text-muted-foreground">
                  No partner goals this day.
                </p>
              )}
            </PlanDaySection>
          </div>
        ) : null}
      </div>
    </div>
  );
}
