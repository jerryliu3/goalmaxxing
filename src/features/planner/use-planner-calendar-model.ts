"use client";

import { useMemo } from "react";
import { buildActiveGoalIndexes } from "@/features/planner/calendar-entries";
import { selectPlannerCalendarStoreProjection } from "@/features/planner/calendar-store-selectors";
import { selectPlannerDraftSessionModel } from "@/features/planner/planner-draft-session-model";
import {
  selectPlannerCalendarModel,
  type PlannerCalendarModel,
  type PlannerCalendarModelArgs,
} from "@/features/planner/planner-calendar-model";

type UsePlannerCalendarModelArgs = Omit<PlannerCalendarModelArgs, "memoizedState"> & {
  /** Sessions recovery mode staged as let go. */
  letGoEntryKeys?: ReadonlySet<string>;
};

export function usePlannerCalendarModel({
  context,
  draftPreview,
  draftPolicy,
  draftCommandState,
  month,
  selectedDay,
  viewMode,
  setupTimezone,
  duoScope,
  categoryFilters,
  endMonthFilters,
  goalIdFilters = [],
  searchQuery,
  partnerCompletionMarkersByDate,
  previewEntryOrderByDay,
  additionalProjectionDays,
  calendarTaskEntriesByDate,
  hideTasks,
  showCompletedGoals,
  hideLinkedParents,
  letGoEntryKeys,
}: UsePlannerCalendarModelArgs): PlannerCalendarModel {
  const currentScopeMonth = month ?? context?.scopeMonth ?? null;
  const draftSession = useMemo(
    () =>
      selectPlannerDraftSessionModel({
        context,
        draftPreview,
        draftPolicy,
        draftCommandState,
        currentScopeMonth,
      }),
    [context, currentScopeMonth, draftCommandState, draftPolicy, draftPreview]
  );
  const activeGoalIndexes = useMemo(
    () =>
      buildActiveGoalIndexes([
        ...Object.values(draftCommandState.moveSources).flatMap((source) =>
          source.entry.activeGoal ? [source.entry.activeGoal] : []
        ),
        ...(context?.activePlan?.goals ?? []),
      ]),
    [context?.activePlan?.goals, draftCommandState.moveSources]
  );
  const calendarStoreProjection = useMemo(
    () =>
      selectPlannerCalendarStoreProjection({
        context,
        effectivePreview: draftSession.effectivePreview,
        draftCommandState,
        activeGoalsByPlanGoalId: activeGoalIndexes.byPlanGoalId,
        activeGoalsByOriginalGoalId: activeGoalIndexes.byOriginalGoalId,
        letGoEntryKeys,
      }),
    [
      activeGoalIndexes.byOriginalGoalId,
      activeGoalIndexes.byPlanGoalId,
      context,
      draftCommandState,
      draftSession.effectivePreview,
      letGoEntryKeys,
    ]
  );

  return useMemo(
    () =>
      selectPlannerCalendarModel({
        context,
        draftPreview,
        draftPolicy,
        draftCommandState,
        month,
        selectedDay,
        viewMode,
        setupTimezone,
        duoScope,
        categoryFilters,
        endMonthFilters,
        goalIdFilters,
        searchQuery,
        partnerCompletionMarkersByDate,
        previewEntryOrderByDay,
        additionalProjectionDays,
        calendarTaskEntriesByDate,
        hideTasks,
        showCompletedGoals,
        hideLinkedParents,
        memoizedState: {
          draftSession,
          activeGoalIndexes,
          calendarStoreProjection,
        },
      }),
    [
      additionalProjectionDays,
      calendarTaskEntriesByDate,
      hideTasks,
      showCompletedGoals,
      hideLinkedParents,
      activeGoalIndexes,
      calendarStoreProjection,
      categoryFilters,
      endMonthFilters,
      goalIdFilters,
      context,
      draftCommandState,
      draftSession,
      draftPolicy,
      draftPreview,
      duoScope,
      endMonthFilters,
      searchQuery,
      month,
      partnerCompletionMarkersByDate,
      previewEntryOrderByDay,
      selectedDay,
      setupTimezone,
      viewMode,
    ]
  );
}
