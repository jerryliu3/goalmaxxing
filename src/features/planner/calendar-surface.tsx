"use client";

import { addDaysToDateString } from "@/lib/goals/periods";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useReportAppSurfaceReady } from "@/components/layout/app-boot-ready";
import {
  buildWeekdayLabels,
  getEntryGoalFirstTitleWithTime,
  isEntryCredited,
  normalizeWeekStartsOn,
} from "@/features/planner/calendar-format";
import { buildEntriesByDateProjection } from "@/features/planner/calendar-entries";
import { useCompletionMutation } from "@/features/planner/use-completion-mutation";
import { useCalendarDraftState } from "@/features/planner/use-calendar-draft-moves";
import { useCoachPageContext } from "@/features/coach/use-coach-page-context";
import {
  useCalendarSurfaceDayEntryViews,
  useCalendarSurfaceSelectedEventState,
  useEffectiveMoveDialogSourceEntryKey,
} from "@/features/planner/use-calendar-surface-derived-state";
import { useCalendarSurfaceMoveSession } from "@/features/planner/use-calendar-surface-move-session";
import { useCalendarSurfacePresentation } from "@/features/planner/use-calendar-surface-presentation";
import {
  useCalendarSurfaceInteractionRefs,
  useCalendarSurfaceUiEffects,
} from "@/features/planner/use-calendar-surface-ui-effects";
import { buildGoalViewSessions, buildGoalViewWindow } from "@/features/planner/goal-view/goal-view-model";
import { useGoalViewProjection } from "@/features/planner/goal-view/use-goal-view-projection";
import { getDateInTimezone, resolveUserTimezone } from "@/lib/dates/timezone";
import {
  buildPlannerContextCacheKey,
  invalidatePlannerRelatedTabCaches,
} from "@/lib/cache/planner-tab-cache";
import { readTabDataCache, writeTabDataCache } from "@/lib/cache/tab-data-cache";
import { useCoalescedRefresh } from "@/lib/cache/use-coalesced-refresh";
import { usePlannerTabCacheInvalidation } from "@/lib/cache/use-planner-tab-cache-invalidation";
import type {
  CalendarSurfaceProps,
  DayPreviewState,
  PlannerContextPayload,
  PlannerDayDetailEntry,
} from "@/features/planner/calendar-surface.types";
import {
  isPlannerTaskCalendarEntry,
} from "@/features/planner/calendar-task-entries";
import { PLANNER_CHECKLIST_PANE_TEST_ID } from "@/features/planner/planner-checklist-scroll";
import {
  getNonPublishablePreviewMessage,
} from "@/features/planner/planner-save-availability";
import { buildMoveSourceOptions } from "@/features/planner/planner-move-source-options";
import { buildPlannerResetGoalOptions } from "@/features/planner/planner-reset-goal-options";
import { useCalendarCompletionControls } from "@/features/planner/use-calendar-completion-controls";
import { usePlannerCalendarModel } from "@/features/planner/use-planner-calendar-model";
import { useCalendarPlannerTasks } from "@/features/planner/use-calendar-planner-tasks";
import {
  buildCalendarVisibleDateWindow,
  selectCalendarViewWindowProjection,
} from "@/features/planner/calendar-view-projection";
import { usePlannerPersistenceActions } from "@/features/planner/use-planner-persistence-actions";
import { applySavedPlannerCommands } from "@/features/planner/planner-saved-context";
import type { SavedPlannerItem } from "@cadence/shared/planner/context";
import { usePlannerDraftCommands } from "@/features/planner/use-planner-draft-commands";
import { usePlannerCalendarDnd } from "@/features/planner/use-planner-calendar-dnd";
import { getApiErrorMessage, getJson, postJson } from "@/lib/api/client";
import { toast } from "sonner";
import { plannerNotice } from "@/features/planner/planner-notice";
import { plannerTaskIdFromEntry } from "@/features/planner/calendar-task-entries";
import { usePlannerContextLoader } from "@/features/planner/use-planner-context-loader";
import { usePlannerSetup } from "@/features/planner/use-planner-setup";
import { usePlannerPreviewSession } from "@/features/planner/use-planner-preview-session";
import { useCalendarTaskCapture } from "@/features/tasks/calendar-task-capture";
import { usePlannerDayPreviewInteractions } from "@/features/planner/use-planner-day-preview-interactions";
import { useCalendarScrollBehavior } from "@/features/planner/use-calendar-scroll-behavior";
import {
  useCalendarEventDetail,
  useCalendarViewNavigation,
} from "@/features/planner/use-calendar-view-navigation";
import { PlannerCalendarSurfaceLayout } from "@/features/planner/planner-calendar-surface-layout";
import { RecoveryBar, RecoveryPrompt } from "@/features/planner/recovery/recovery-entry";
import { RecoveryReviewPanel } from "@/features/planner/recovery/recovery-review-panel";
import { useRecoveryReview, type RecoveryLens } from "@/features/planner/recovery/use-recovery-review";
import { persistImmediatePlannerMove } from "@/lib/planner/persist-immediate-move";
import { canConfirmDraftMove, resolveStagedDraftMove } from "@/features/planner/draft-move-confirm";
import {
  persistedUnscheduledUnitKeys,
  selectUnscheduledDraftMove,
  UnscheduledDraftMoveProvider,
  type UnscheduledDraftMoveRequest,
} from "@/features/planner/unscheduled-draft-move";
import {
  getScopeDateRange,
  countDateWindowDays,
  monthFromDate,
  nextMonth,
} from "@/lib/planner/dates";
import { MAX_PLANNER_WINDOW_DAYS } from "@/lib/planner/contracts/bounds";
import {
  pruneOptimisticCompletionFacts,
  type OptimisticCompletionFacts,
} from "@/lib/planner/optimistic-completion-facts";

const noop = () => {};

function stageDiscoveredUnscheduledMove({
  goalId,
  move,
  loadedContext,
}: {
  goalId: string;
  move: { goalId: string; unitKey: string; sourceDate: string; scheduledDate: string };
  loadedContext: PlannerContextPayload;
}) {
  const activeGoal = loadedContext.activePlan?.goals.find(
    (goal) => goal.original_goal_id === goalId
  );
  const activeItem = activeGoal
    ? loadedContext.activePlan?.items.find(
        (item) =>
          item.plan_goal_id === activeGoal.id && item.unit_key === move.unitKey
      )
    : null;
  const sourceUnit = loadedContext.preview?.workUnits.find(
    (unit) => unit.originalGoalId === move.goalId && unit.unitKey === move.unitKey
  );
  const sourceEntry =
    activeGoal && activeItem && sourceUnit
      ? buildEntriesByDateProjection({
          workUnits: [sourceUnit],
          activeItems: [activeItem],
          activeGoalsByPlanGoalId: new Map([[activeGoal.id, activeGoal]]),
          activeGoalsByOriginalGoalId: new Map([[goalId, activeGoal]]),
          goalTitles: loadedContext.goalTitles,
          draftItemEdits: {},
        }).entryByKey.get(`${goalId}:${move.unitKey}`)
      : undefined;
  if (!activeItem || !sourceUnit || !sourceEntry) {
    return null;
  }
  return {
    activeItem,
    sourceUnit,
    sourceEntry,
    sourceDate: activeItem.scheduled_date ?? move.sourceDate,
  };
}

export function CalendarSurface({
  goalTimelineOpen = false,
  onGoalTimelineOpenChange,
  recoveryReviewRequested = false,
  onRecoveryReviewRequestHandled = noop,
  activeTab,
  month,
  selectedDay,
  viewMode: routeViewMode,
  onMonthChange,
  onSelectedDayChange,
  onPlannerMutation,
  duoScope = "me",
  partnerCompletionMarkersByDate,
  partnerOverlayError,
  partnerLabel = null,
  viewerSubject = null,
  partnerSubject = null,
}: CalendarSurfaceProps) {
  // Read the browser-only cache after hydration. Reading sessionStorage in the
  // initial render makes the client tree differ from the server's loading tree
  // and React can discard a user's first interaction while rebuilding it.
  const [context, setContext] = useState<PlannerContextPayload | null>(null);
  const [loading, setLoading] = useState(Boolean(month));
  useLayoutEffect(() => {
    if (!month || goalTimelineOpen) {
      return;
    }
    const cached = readTabDataCache<PlannerContextPayload>(
      buildPlannerContextCacheKey(month)
    );
    if (!cached) {
      return;
    }
    setContext(cached);
    setLoading(false);
  }, [goalTimelineOpen, month]);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [categoryFilters, setCategoryFilters] = useState<string[]>([]);
  const [goalIdFilters, setGoalIdFilters] = useState<string[]>([]);
  // Recovery mode: only the slipped goals show (unless the full calendar is on) and only they move.
  const [recoveryLens, setRecoveryLens] = useState<RecoveryLens | null>(null);
  const [plannerMutationCount, setPlannerMutationCount] = useState(0);
  const [calendarFocusedGoalId, setCalendarFocusedGoalId] = useState<string | null>(
    null
  );
  const [endMonthFilters, setEndMonthFilters] = useState<string[]>([]);
  const [showCompletedGoals, setShowCompletedGoals] = useState(false);
  const [hideLinkedParents, setHideLinkedParents] = useState(false);
  // Goal View is a lens on the same planner context, not a calendar view mode.
  const [goalViewOpen, setGoalViewOpen] = useState(goalTimelineOpen);
  const [goalViewWindow, setGoalViewWindow] = useState<{ start: string; end: string } | null>(null);
  const goalViewVisible = goalViewOpen && goalViewWindow !== null;
  const [goalViewAnchorDate, setGoalViewAnchorDate] = useState<string | null>(null);
  useEffect(() => {
    setGoalViewOpen(goalTimelineOpen);
    if (goalTimelineOpen) setGoalViewAnchorDate(null);
  }, [goalTimelineOpen]);
  const [searchQuery, setSearchQuery] = useState("");
  const {
    draftPolicy,
    setDraftPolicy,
    draftPreview,
    setDraftPreview,
    draftPreviewWindow,
    setDraftPreviewWindow,
    draftCommandState,
    dispatchDraftCommand,
    draftPolicyRef,
    clearDraftSession,
  } = useCalendarDraftState();
  const [selectedEventEntryKey, setSelectedEventEntryKey] = useState<string | null>(
    null
  );
  const resetPlannerEntrySelection = useCallback((options?: { clearGoalFocus?: boolean }) => {
    setSelectedEventEntryKey(null);
    if (options?.clearGoalFocus !== false) {
      setCalendarFocusedGoalId(null);
    }
  }, []);
  const togglePlannerGoalSelection = useCallback(
    (
      entry: PlannerDayDetailEntry,
      options: {
        applyGoalFocus: boolean;
      }
    ) => {
      const isActive =
        selectedEventEntryKey === entry.key &&
        (!options.applyGoalFocus ||
          isPlannerTaskCalendarEntry(entry) ||
          calendarFocusedGoalId === entry.originalGoalId);
      if (isActive) {
        resetPlannerEntrySelection({ clearGoalFocus: options.applyGoalFocus });
        return;
      }
      setSelectedEventEntryKey(entry.key);
      if (options.applyGoalFocus && !isPlannerTaskCalendarEntry(entry)) {
        setCalendarFocusedGoalId(entry.originalGoalId);
      } else if (!options.applyGoalFocus) {
        setCalendarFocusedGoalId(null);
      }
    },
    [calendarFocusedGoalId, resetPlannerEntrySelection, selectedEventEntryKey]
  );
  const [dayPreview, setDayPreview] = useState<DayPreviewState | null>(null);
  const [expandedPreviewDay, setExpandedPreviewDay] = useState<string | null>(null);
  const [moveDialogDay, setMoveDialogDay] = useState<string | null>(null);
  const [moveDialogSourceEntryKey, setMoveDialogSourceEntryKey] = useState<string>("");
  const [warningsOpen, setWarningsOpen] = useState(false);
  // Intentionally session-scoped for now; dismissal resets on page reload.
  const [warningsDismissed, setWarningsDismissed] = useState(false);
  const [localSelectedDay, setLocalSelectedDay] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState(routeViewMode);
  const committedViewModeRef = useRef(routeViewMode);
  const commitViewMode = useCallback((nextViewMode: typeof routeViewMode) => {
    committedViewModeRef.current = nextViewMode;
    setViewMode(nextViewMode);
  }, []);
  useEffect(() => {
    if (routeViewMode === committedViewModeRef.current) {
      return;
    }
    committedViewModeRef.current = routeViewMode;
    setViewMode(routeViewMode);
  }, [routeViewMode]);
  useEffect(() => {
    const resetTimer = window.setTimeout(() => setLocalSelectedDay(null), 0);
    return () => window.clearTimeout(resetTimer);
  }, [month, selectedDay, viewMode]);
  useEffect(() => {
    const resetTimer = window.setTimeout(() => resetPlannerEntrySelection(), 0);
    return () => window.clearTimeout(resetTimer);
  }, [month, resetPlannerEntrySelection]);
  useEffect(() => {
    if (!selectedEventEntryKey) {
      return;
    }
    // pointerdown (not click) so outside dismiss runs before the next entry click handler.
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) {
        return;
      }
      // Checklist chrome (tasks, drag, section toggles) should not dismiss the
      // open session editor; entry clicks still update selection via click.
      if (
        target.closest(`[data-testid="${PLANNER_CHECKLIST_PANE_TEST_ID}"]`)
      ) {
        return;
      }
      if (target.closest("[data-planner-entry-key]")) {
        return;
      }
      if (target.closest("[data-plan-entry-editor='true']")) {
        return;
      }
      resetPlannerEntrySelection();
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [resetPlannerEntrySelection, selectedEventEntryKey]);
  const [expandedMonthRows, setExpandedMonthRows] = useState(false);
  const [previewEntryOrderByDay, setPreviewEntryOrderByDay] = useState<
    Record<string, string[]>
  >({});
  const [mutationLoadingKey, setMutationLoadingKey] = useState<string | null>(null);
  const [optimisticCompletionFacts, setOptimisticCompletionFacts] =
    useState<OptimisticCompletionFacts>(() => new Map());
  const [error, setError] = useState<string | null>(null);
  const [setupTimezone, setSetupTimezone] = useState(resolveUserTimezone());
  const [setupWeekStartsOn, setSetupWeekStartsOn] = useState(1);
  const [setupRestWeekdays, setSetupRestWeekdays] = useState<number[]>([]);
  // Tasks are visible by default; this filter only hides tasks.
  const [hideTasks, setHideTasks] = useState(false);
  const {
    hoverPreviewTimerRef,
    hoverPreviewCloseTimerRef,
    longPressTimerRef,
    longPressTriggeredRef,
    pointerPressActiveRef,
    pointerInsideDayPreviewRef,
    lastTouchTapRef,
    suppressDayCellClickRef,
    calendarPreparedRef,
    skipInvalidationReloadRef,
    dayPreviewRef,
    calendarGridViewportRef,
    multiMonthGridScrollRef,
    monthScrollAlignmentKeyRef,
    calendarHorizontalAlignmentKeyRef,
    isDayPreviewSurfaceTarget,
  } = useCalendarSurfaceInteractionRefs();

  useEffect(() => {
    if (activeTab !== "calendar") plannerNotice.dismiss();
    return () => plannerNotice.dismiss();
  }, [activeTab]);

  const loadContext = usePlannerContextLoader({
    activeTab,
    month,
    selectedDay,
    viewMode,
    goalViewOpen,
    setGoalViewWindow,
    goalViewAnchorDate,
    setupTimezone,
    setupWeekStartsOn,
    onMonthChange,
    setContext,
    setLoading,
    setError,
    setSetupTimezone,
    setSetupWeekStartsOn,
    setSetupRestWeekdays,
    draftPolicyRef,
    calendarPreparedRef,
  });

  useEffect(() => {
    if (activeTab !== "calendar") {
      calendarPreparedRef.current = false;
    }
  }, [activeTab]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadContext();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadContext]);

  const handlePlannerMutation = useCallback(() => {
    skipInvalidationReloadRef.current = true;
    invalidatePlannerRelatedTabCaches();
    setPlannerMutationCount((count) => count + 1);
    onPlannerMutation();
  }, [onPlannerMutation]);

  const additionalProjectionDays = useMemo(
    () =>
      [
        localSelectedDay,
        expandedPreviewDay,
        moveDialogDay,
        dayPreview?.day ?? null,
      ].filter((day): day is string => Boolean(day)),
    [dayPreview?.day, expandedPreviewDay, localSelectedDay, moveDialogDay]
  );
  const calendarTodayForTasks =
    context?.asOfDate ??
    getDateInTimezone(new Date(), context?.timezone ?? setupTimezone);
  const calendarTaskQueryWindow = useMemo(() => {
    const projection = selectCalendarViewWindowProjection({
      month,
      selectedDay,
      calendarToday: calendarTodayForTasks,
      weekStartsOn: normalizeWeekStartsOn(
        context?.preferences?.defaultPolicy.weekStartsOn
      ),
      viewMode,
    });
    return buildCalendarVisibleDateWindow([
      ...projection.visibleDays,
      ...additionalProjectionDays,
    ]);
  }, [
    additionalProjectionDays,
    calendarTodayForTasks,
    context?.preferences?.defaultPolicy.weekStartsOn,
    month,
    selectedDay,
    viewMode,
  ]);
  const { goalViewDays, projectionDays: modelProjectionDays } = useGoalViewProjection({
    open: goalViewOpen,
    window: goalViewWindow,
    baseProjectionDays: additionalProjectionDays,
  });
  const recoveryGoalIds =
    recoveryLens && !recoveryLens.showFullCalendar ? recoveryLens.goalIds : null;
  const calendarHidesTasks = hideTasks || recoveryGoalIds !== null;
  const recoveryLetGoKeys = recoveryLens?.letGoEntryKeys;
  const letGoEntryKeys = useMemo(
    () => (recoveryLetGoKeys?.length ? new Set(recoveryLetGoKeys) : undefined),
    [recoveryLetGoKeys]
  );
  const { taskEntriesByDate, completeTask, rescheduleTask } = useCalendarPlannerTasks({
    enabled: !hideTasks && duoScope !== "partner",
    from: calendarTaskQueryWindow?.start ?? null,
    to: calendarTaskQueryWindow?.end ?? null,
  });
  const {
    currentScopeMonth,
    weekStartsOn,
    calendarToday,
    viewProjection,
    warningModel,
    draftSession,
    dayAccessors,
    saveAvailability,
    viewWindow,
    eligibilityNotices,
  } = usePlannerCalendarModel({
    context,
    draftPreview,
    draftPolicy,
    draftCommandState,
    month,
    selectedDay: localSelectedDay ?? selectedDay,
    viewMode,
    setupTimezone,
    duoScope,
    categoryFilters,
    goalIdFilters: recoveryGoalIds ?? goalIdFilters,
    endMonthFilters,
    searchQuery,
    partnerCompletionMarkersByDate,
    previewEntryOrderByDay,
    additionalProjectionDays: modelProjectionDays,
    calendarTaskEntriesByDate: taskEntriesByDate,
    hideTasks: calendarHidesTasks,
    letGoEntryKeys,
    // Goal View is a list lens, so it follows the Filters toggle even over Day.
    showCompletedGoals:
      viewMode === "day" && !goalViewOpen ? true : showCompletedGoals,
    hideLinkedParents,
  });
  const {
    cells,
    cellByDate,
    focusedDay,
    focusedWeekDays,
    focusedWeekCells,
  } = viewProjection;
  const weekdayLabels = useMemo(
    () => buildWeekdayLabels(weekStartsOn),
    [weekStartsOn]
  );
  const {
    effectiveDraftPolicy,
    effectivePreview,
    draftSaveCommands,
    hasDraftSession,
    draftWindowWorkUnits,
    draftWindowUnitByEntryKey,
    draftSaveWindowResult,
    draftSaveWindow,
  } = draftSession;
  const refreshContextInBackground = useCoalescedRefresh(async () => {
    const options = { showLoading: false, toastOnError: false, forcePrepare: true };
    const result = await loadContext(options);
    // One quiet retry; a persistent failure stays available through the existing inline Retry.
    if (result === "failed") await loadContext(options);
  });
  usePlannerTabCacheInvalidation(() => {
    if (activeTab !== "calendar") {
      return;
    }
    if (skipInvalidationReloadRef.current) {
      skipInvalidationReloadRef.current = false;
      return;
    }
    refreshContextInBackground();
  });
  const {
    entriesByDate,
    entryByKey,
    entryDayByKey,
    effectiveDraftItemEdits,
    invalidLockGoalSummaries,
    totalInvalidLockSessionCount,
    invalidLockGoalCount,
    goalFilterOptions,
    endMonthOptions,
    effectiveEndMonthFilters,
    getCompletionFactMarkersForDay,
    getOrderedEntriesForDay,
    canMutateEntryOnDay: canMutatePlannerEntryOnDay,
    plannerReadOnly,
  } = dayAccessors;
  const canMutateEntryOnDay = useMemo(() => {
    if (!recoveryLens) return canMutatePlannerEntryOnDay;
    const goalIds = new Set(recoveryLens.goalIds);
    return (entry: PlannerDayDetailEntry, day: string | null) =>
      !isPlannerTaskCalendarEntry(entry) &&
      goalIds.has(entry.originalGoalId) &&
      canMutatePlannerEntryOnDay(entry, day);
  }, [canMutatePlannerEntryOnDay, recoveryLens]);
  useEffect(() => {
    if (loading || !context) return;
    const visibleGoalIds = new Set(goalFilterOptions.map((option) => option.value));
    setGoalIdFilters((selected) => {
      const visibleSelection = selected.filter((goalId) => visibleGoalIds.has(goalId));
      return visibleSelection.length === selected.length ? selected : visibleSelection;
    });
  }, [context, goalFilterOptions, loading]);
  const goalViewSessions = useMemo(
    () => buildGoalViewSessions(goalViewDays, getOrderedEntriesForDay),
    [getOrderedEntriesForDay, goalViewDays]
  );
  useEffect(() => {
    setOptimisticCompletionFacts((overlay) =>
      pruneOptimisticCompletionFacts(overlay, (goalId, date) => {
        const creditedOnDay = getOrderedEntriesForDay(date).some(
          (entry) => entry.originalGoalId === goalId && isEntryCredited(entry)
        );
        if (creditedOnDay) {
          return true;
        }
        return getCompletionFactMarkersForDay(date).some(
          (marker) => marker.originalGoalId === goalId && marker.owner !== "partner"
        );
      })
    );
  }, [getCompletionFactMarkersForDay, getOrderedEntriesForDay]);
  const effectiveSelectedDay = localSelectedDay;
  const {
    selectedEventEntry,
    selectedEventBaselineUnit,
    selectedEventDraftScheduledDate,
    selectedEventDraftTimeInputValue,
  } = useCalendarSurfaceSelectedEventState({
    selectedEventEntryKey,
    entryByKey,
    effectiveDraftItemEdits,
    draftWindowUnitByEntryKey,
    effectiveSelectedDay,
  });

  const {
    pendingMonthAlignment,
    setPendingMonthAlignment,
    monthScrollAnchorDay,
    resolveMonthScopedTopRowDay,
    resolveWeekdayAlignedAnchorDay,
    navigateToOpenInstance,
    jumpToToday: jumpToTodayBase,
    moveViewWindow: moveViewWindowBase,
    setCalendarViewMode,
  } = useCalendarViewNavigation({
    viewMode,
    month,
    focusedDay,
    focusedWeekDays,
    calendarToday,
    setupWeekStartsOn,
    cellByDate,
    cells,
    onMonthChange,
    onSelectedDayChange,
    setDayPreview,
    setSelectedEventEntryKey,
    setLocalSelectedDay,
    onRenderedViewModeChange: commitViewMode,
    multiMonthGridScrollRef,
    monthScrollAlignmentKeyRef,
    calendarHorizontalAlignmentKeyRef,
  });

  const {
    showTodayShortcut,
    handleMonthScopedGridScroll,
    handleCalendarGridViewportScroll,
  } = useCalendarScrollBehavior({
    viewMode,
    month,
    context,
    calendarToday,
    focusedDay,
    focusedWeekDays,
    pendingMonthAlignment,
    setPendingMonthAlignment,
    monthScrollAnchorDay,
    resolveWeekdayAlignedAnchorDay,
    resolveMonthScopedTopRowDay,
    multiMonthGridScrollRef,
    calendarGridViewportRef,
    monthScrollAlignmentKeyRef,
    calendarHorizontalAlignmentKeyRef,
  });

  const {
    selectedGoalOpenInstances,
    selectedGoalOpenInstanceIndex,
    canNavigateToFirstOpenInstance,
    canNavigateToPreviousOpenInstance,
    canNavigateToNextOpenInstance,
    canNavigateToLastOpenInstance,
  } = useCalendarEventDetail({
    selectedEventEntry,
    selectedEventEntryKey,
    entriesByDate,
  });

  const {
    focusedDayEntries,
    focusedDayCompletionFactMarkers,
    previewDayEntries,
    previewDayCompletionFactMarkers,
    expandedPreviewEntries,
    expandedPreviewCompletionFactMarkers,
    moveDialogEntriesForTargetDay,
  } = useCalendarSurfaceDayEntryViews({
    focusedDay,
    dayPreviewDay: dayPreview?.day ?? null,
    expandedPreviewDay,
    moveDialogDay,
    getOrderedEntriesForDay,
    getCompletionFactMarkersForDay,
  });
  const scopeMonth = context?.scopeMonth ?? null;
  const {
    queueDraftMoveCommand,
    updateDraftScheduledDate,
    updateDraftScheduledTimeOverride,
  } = usePlannerDraftCommands({
    context,
    scopeMonth,
    currentScopeMonth,
    draftWindowWorkUnits,
    draftWindowUnitByEntryKey,
    effectiveDraftItemEdits,
    draftSaveCommands,
    draftCommandState,
    dispatchDraftCommand,
  });
  const moveDialogSourceOptions = useMemo(
    () =>
      buildMoveSourceOptions({
        targetDay: moveDialogDay,
        scopeMonth,
        moveDialogEntriesForTargetDay,
        entriesByDate,
        draftWindowUnitByEntryKey,
        canMutateEntryOnDay,
        getEntryGoalFirstTitleWithTime,
      }),
    [
      canMutateEntryOnDay,
      draftWindowUnitByEntryKey,
      entriesByDate,
      moveDialogDay,
      moveDialogEntriesForTargetDay,
      scopeMonth,
    ]
  );
  const queueUnscheduledDraftMove = useCallback(
    async ({
      goalId,
      targetDate,
      goalStartDate,
      goalEndDate,
      localMove,
    }: UnscheduledDraftMoveRequest) => {
      let move = localMove;
      const localEntry = move
        ? [...entriesByDate.values()].flat().find(
            (candidate) =>
              candidate.originalGoalId === goalId &&
              candidate.unitKey === move?.unitKey &&
              !candidate.draftGhost
          )
        : null;
      let expandedContext: PlannerContextPayload | null = null;
      // A visible preview may invent a placement for a session whose persisted
      // source is outside this window. Discover that source before staging it.
      const goalSpansOtherMonths = Boolean(goalEndDate && (
        monthFromDate(goalStartDate) !== context?.scopeMonth ||
        monthFromDate(goalEndDate) !== context?.scopeMonth
      ));
      const buildDiscoveryWindow = () => {
        let discoveryEndMonth = monthFromDate(targetDate);
        for (let index = 1; index < 12; index += 1) {
          discoveryEndMonth = nextMonth(discoveryEndMonth);
        }
        const goalWindow = {
          start: getScopeDateRange(monthFromDate(goalStartDate < targetDate ? goalStartDate : targetDate)).start,
          end: getScopeDateRange(goalEndDate && goalEndDate > targetDate ? monthFromDate(goalEndDate) : monthFromDate(targetDate)).end,
        };
        // Include earlier months for bounded lifetime goals: their earliest
        // incomplete session can be overdue rather than upcoming.
        // Open-ended goals keep the rolling +12 month discovery window — a
        // deadline is not required for Unscheduled moves.
        return goalEndDate && countDateWindowDays(goalWindow) <= MAX_PLANNER_WINDOW_DAYS
          ? goalWindow
          : {
              start: getScopeDateRange(monthFromDate(targetDate)).start,
              end: getScopeDateRange(discoveryEndMonth).end,
            };
      };
      const loadDiscoveryContext = async (forcePrepare: boolean) => {
        if (!context) {
          throw new Error("Planner context is unavailable.");
        }
        const discoveryWindow = buildDiscoveryWindow();
        if (forcePrepare) {
          return postJson<PlannerContextPayload>("/api/planner/prepare", {
            scopeMonth: context.scopeMonth,
            visibleStart: discoveryWindow.start,
            visibleEnd: discoveryWindow.end,
          });
        }
        return getJson<PlannerContextPayload>("/api/planner/context", {
          query: {
            scopeMonth: context.scopeMonth,
            visibleStart: discoveryWindow.start,
            visibleEnd: discoveryWindow.end,
          },
        });
      };
      const selectPersistedMove = (payload: PlannerContextPayload) =>
        selectUnscheduledDraftMove({
          goalId,
          targetDate,
          workUnits: payload.preview?.workUnits ?? [],
          persistedUnitKeys: persistedUnscheduledUnitKeys(payload.activePlan),
        });

      if (!move || !localEntry?.activeItem || goalSpansOtherMonths) {
        if (!context) {
          plannerNotice.error("Planner context is unavailable.");
          return false;
        }
        try {
          expandedContext = await loadDiscoveryContext(false);
        } catch (error) {
          plannerNotice.error(
            getApiErrorMessage(error, "Planned sessions could not be loaded.")
          );
          return false;
        }
        move = selectPersistedMove(expandedContext);
        // Goal creation can finish before prepare writes planner_items. Preview
        // may still invent ghost placements; prepare once and retry discovery.
        if (!move) {
          try {
            expandedContext = await loadDiscoveryContext(true);
            move = selectPersistedMove(expandedContext);
          } catch (error) {
            plannerNotice.error(
              getApiErrorMessage(
                error,
                "Planned sessions are still being prepared. Try again in a moment."
              )
            );
            return false;
          }
        }
      }
      if (!move) {
        plannerNotice.error(
          "Planned sessions are still being prepared for this goal. Wait for the calendar to settle, then try again."
        );
        return false;
      }
      if (expandedContext) {
        let staged = stageDiscoveredUnscheduledMove({
          goalId,
          move,
          loadedContext: expandedContext,
        });
        let stagedContext = expandedContext;
        let stagedMove = move;
        if (!staged) {
          // Last-chance prepare: creation/generation briefly disagreed.
          try {
            const retried = await loadDiscoveryContext(true);
            const retriedMove = selectPersistedMove(retried);
            if (!retriedMove) {
              plannerNotice.error(
                "Planned sessions are still being prepared for this goal. Wait for the calendar to settle, then try again."
              );
              return false;
            }
            staged = stageDiscoveredUnscheduledMove({
              goalId,
              move: retriedMove,
              loadedContext: retried,
            });
            stagedContext = retried;
            stagedMove = retriedMove;
          } catch (error) {
            plannerNotice.error(
              getApiErrorMessage(
                error,
                "Planned sessions are still being prepared. Try again in a moment."
              )
            );
            return false;
          }
        }
        if (!staged) {
          plannerNotice.error(
            "Planned sessions are still being prepared for this goal. Wait for the calendar to settle, then try again."
          );
          return false;
        }
        setContext(stagedContext);
        writeTabDataCache(
          buildPlannerContextCacheKey(stagedContext.scopeMonth),
          stagedContext
        );
        dispatchDraftCommand({
          type: "upsert_move",
          goalId: stagedMove.goalId,
          unitKey: stagedMove.unitKey,
          sourceDate: staged.sourceDate,
          scheduledDate: stagedMove.scheduledDate,
          source: { entry: staged.sourceEntry, unit: staged.sourceUnit },
        });
        return true;
      }
      if (!localEntry?.activeItem) {
        plannerNotice.error("That planned session is not available in this calendar draft.");
        return false;
      }
      return queueDraftMoveCommand({
        entry: localEntry,
        nextDate: move.scheduledDate,
        source: "date_input",
      });
    },
    [context, dispatchDraftCommand, entriesByDate, queueDraftMoveCommand]
  );
  const effectiveMoveDialogSourceEntryKey = useEffectiveMoveDialogSourceEntryKey({
    moveDialogSourceEntryKey,
    moveDialogSourceOptions,
  });
  const {
    warningSuggestedNextSteps,
    hasPlannerWarnings,
    plannerWarningSeverity,
    plannerWarningBannerCopy,
  } = warningModel;
  const {
    draftSaveBlocked,
    draftSaveBlockedMessage,
    rebuildBlockedMessage,
    canResetPlan,
    hasUnsavedPlannerChanges,
    canShowSaveAction,
  } = saveAvailability;
  const {
    resolvedFocusedDay,
    viewHeading,
    fixedViewHeadingWidthCh,
    previousWindowAriaLabel,
    nextWindowAriaLabel,
    stepDays,
  } = viewWindow;
  useCalendarSurfaceUiEffects({
    plannerWarningSeverity,
    dayPreview,
    hoverPreviewTimerRef,
    hoverPreviewCloseTimerRef,
    longPressTimerRef,
    pointerPressActiveRef,
    pointerInsideDayPreviewRef,
    setWarningsDismissed,
  });

  const revealTasks = useCallback(() => setHideTasks(false), []);
  const taskCapture = useCalendarTaskCapture({
    today: calendarToday, readOnly: plannerReadOnly, revealTasks,
  });
  const dayPreviewInteractions = usePlannerDayPreviewInteractions({
    onLongPressDay: taskCapture.open,
    renderTaskComposer: taskCapture.render,
    dayPreview,
    setDayPreview,
    setExpandedPreviewDay,
    setMoveDialogDay,
    setMoveDialogSourceEntryKey,
    setSelectedEventEntryKey,
    setLocalSelectedDay,
    onSelectedDayChange,
    hoverPreviewTimerRef,
    hoverPreviewCloseTimerRef,
    longPressTimerRef,
    longPressTriggeredRef,
    pointerPressActiveRef,
    pointerInsideDayPreviewRef,
    lastTouchTapRef,
    suppressDayCellClickRef,
    dayPreviewRef,
    isDayPreviewSurfaceTarget,
  });
  const {
    clearHoverPreviewTimer,
    clearHoverPreviewCloseTimer,
    openMoveDialogForDay,
  } = dayPreviewInteractions;

  const {
    requestPreviewForWindow,
    refreshDraftPreview,
    applyPolicyReplanMoves,
    clearDraftMoveCommands,
    cacheDraftPreviewForWindow,
  } = usePlannerPreviewSession({
    context,
    effectivePreview,
    draftSaveWindow,
    draftSaveWindowResult,
    draftWindowWorkUnits,
    draftCommandState,
    draftSaveCommands,
    dispatchDraftCommand,
    setDraftPreview,
    setDraftPreviewWindow,
  });

  const nonPublishablePreviewMessage = useCallback(
    (preview: NonNullable<PlannerContextPayload["preview"]>) =>
      getNonPublishablePreviewMessage({
        preview,
        context,
        draftSaveWindow,
      }),
    [context, draftSaveWindow]
  );
  const { setupLoading, submitSetup } = usePlannerSetup({
    setupTimezone,
    setupWeekStartsOn,
    setupRestWeekdays,
    month,
    onMonthChange,
    clearDraftSession,
    handlePlannerMutation,
    loadContext,
    setSettingsOpen,
  });

  const runCompletionMutation = useCompletionMutation();
  useCoachPageContext({ surface: activeTab === "calendar" ? "plan" : "checklist", view: goalViewOpen ? "goals" : viewMode,
    selectedDate: localSelectedDay ?? selectedDay ?? (month ? `${month}-01` : undefined),
    selectedGoalId: selectedEventEntry?.entryKind === "task" ? undefined : selectedEventEntry?.originalGoalId,
    selectedItemId: selectedEventEntry?.activeItem?.id,
    selectedTaskId: selectedEventEntry?.entryKind === "task" ? selectedEventEntry.originalGoalId : undefined,
    scope: duoScope === "me" ? "self" : "duo", hasDraft: hasDraftSession,
  });

  const {
    draggingEntryKey,
    getDragEntryLabel,
    getDragDayLabel,
    renderEntryDragOverlay,
    handleDndEntryDragStart,
    handleDndEntryDragOver,
    handleDndEntryDragEnd,
    handleDndEntryDragCancel,
  } = usePlannerCalendarDnd({
    entryByKey,
    entryDayByKey,
    getEntriesForDay: getOrderedEntriesForDay,
    getEntryGoalFirstTitleWithTime,
    setPreviewEntryOrderByDay,
    queueDraftMoveCommand,
    rescheduleCalendarTask: async (entry, nextDate) => {
      const taskId = plannerTaskIdFromEntry(entry);
      if (!taskId) {
        return;
      }
      try {
        await rescheduleTask(taskId, nextDate);
        handlePlannerMutation();
      } catch (error) {
        toast.error(getApiErrorMessage(error, "Could not reschedule the task."));
      }
    },
    clearHoverPreviewTimer,
    pointerPressActiveRef,
  });
  const { canMutatePlanItems, toggleItemLock, toggleDateFact } =
    useCalendarCompletionControls({
      context,
      hasDraftSession,
      draftSaveCommands,
      effectiveDraftPolicy,
      effectiveDraftItemEdits,
      effectiveSelectedDay,
      setMutationLoadingKey,
      setOptimisticCompletionFacts,
      runCompletionMutation,
      handlePlannerMutation,
      loadContext,
      refreshDraftPreview,
      completePlannerTask: completeTask,
    });

  const { closeMoveDialog, submitMoveDialog, contractExpandedPreview } =
    useCalendarSurfaceMoveSession({
      moveDialogDay,
      setMoveDialogDay,
      setMoveDialogSourceEntryKey,
      effectiveMoveDialogSourceEntryKey,
      moveDialogSourceOptions,
      queueDraftMoveCommand,
      expandedPreviewDay,
      setExpandedPreviewDay,
      dayPreviewInteractions,
    });

  const acceptPlannerScheduleDigest = useCallback(
    (scheduleDigest: string | null, savedItems: SavedPlannerItem[] | null) => {
      if (!scheduleDigest || !context || !draftSaveWindow) {
        return;
      }
      const savedContext = applySavedPlannerCommands(context, draftSaveCommands, scheduleDigest, savedItems, draftSaveWindow);
      // loadContext reads even a stale cache before fetching. Update both
      // baselines so a failed fetch cannot restore the old digest or source date.
      writeTabDataCache(buildPlannerContextCacheKey(savedContext.scopeMonth), savedContext, 0);
      if (goalViewOpen) {
        writeTabDataCache(
          buildPlannerContextCacheKey(savedContext.scopeMonth, buildGoalViewWindow(savedContext.asOfDate)),
          savedContext,
          0
        );
      }
      setContext(savedContext);
    },
    [context, draftSaveCommands, draftSaveWindow, goalViewOpen]
  );

  const {
    saveLoading,
    resetLoading,
    fullResetLoading,
    goalResetLoading,
    rebuildLoading,
    savePlan,
    resetPlan,
    resetPlanFully,
    resetPlanForGoals,
    rebuildSchedule,
    discardDraftChanges,
  } = usePlannerPersistenceActions({
      context,
      month,
      hasDraftSession,
      draftSaveWindow,
      draftSaveWindowResult,
      draftSaveCommands,
      effectiveDraftPolicy,
      draftPreview,
      draftPreviewWindow,
      clearDraftSession,
      onScheduleDigestChange: acceptPlannerScheduleDigest,
      handlePlannerMutation,
      loadContext,
      cacheDraftPreviewForWindow,
      requestPreviewForWindow,
    });

  const resetGoalOptions = useMemo(
    () =>
      buildPlannerResetGoalOptions(context?.activePlan?.goals, context?.asOfDate ?? ""),
    [context?.activePlan?.goals, context?.asOfDate]
  );
  const confirmStagedDraftMove = useCallback(
    async (entry: PlannerDayDetailEntry, day: string) => {
      if (!context) {
        plannerNotice.error("Planner context is unavailable.");
        return;
      }
      const resolvedMove = resolveStagedDraftMove(entry, day);
      if (!resolvedMove) {
        plannerNotice.error("This draft move is no longer available.");
        return;
      }
      setMutationLoadingKey(entry.key);
      try {
        await persistImmediatePlannerMove({
          context,
          goalId: entry.originalGoalId,
          unitKey: entry.unitKey,
          sourceDate: resolvedMove.sourceDate,
          scheduledDate: resolvedMove.scheduledDate,
        });
        handlePlannerMutation();
        const loaded = await loadContext({ showLoading: false, toastOnError: false });
        if (loaded === "applied") {
          dispatchDraftCommand({
            type: "remove_kind",
            kind: "move_item",
            goalId: entry.originalGoalId,
            unitKey: entry.unitKey,
          });
          setDraftPreview(null);
          setDraftPreviewWindow(null);
        }
        plannerNotice.success("Session move saved.");
      } catch (error) {
        plannerNotice.error(
          error instanceof Error ? error.message : "The session could not be moved."
        );
      } finally {
        setMutationLoadingKey(null);
      }
    },
    [context, dispatchDraftCommand, handlePlannerMutation, loadContext]
  );
  const cancelStagedDraftMove = useCallback(
    (entry: PlannerDayDetailEntry) => {
      if (!canConfirmDraftMove(entry)) {
        plannerNotice.error("This draft move is no longer available.");
        return;
      }
      clearDraftMoveCommands([`${entry.originalGoalId}:${entry.unitKey}`]);
    },
    [clearDraftMoveCommands]
  );
  const recoveryDraftMoves = useMemo(
    () =>
      draftSaveCommands.flatMap((command) =>
        command.kind === "move_item" && command.scheduledDate !== command.sourceDate ? [command] : []
      ),
    [draftSaveCommands]
  );
  const stageRecoveryMoves = useCallback(
    (moves: Array<{ goalId: string; unitKey: string; sourceDate: string; scheduledDate: string | null }>) => {
      for (const move of moves) {
        const key = `${move.goalId}:${move.unitKey}`;
        const entry = entryByKey.get(key);
        const unit = draftWindowUnitByEntryKey.get(key);
        dispatchDraftCommand({
          type: "upsert_move",
          ...move,
          source: entry && unit ? { entry, unit } : undefined,
        });
      }
    },
    [dispatchDraftCommand, entryByKey, draftWindowUnitByEntryKey]
  );
  const unstageRecoveryMoves = useCallback(
    (entries: Array<{ goalId: string; unitKey: string }>) => {
      for (const entry of entries) dispatchDraftCommand({ type: "remove_kind", kind: "move_item", ...entry });
    },
    [dispatchDraftCommand]
  );
  const recoveryReview = useRecoveryReview({
    enabled: activeTab === "calendar" && !plannerReadOnly,
    refreshKey: `${context?.asOfDate ?? ""}:${context?.revisions.scheduleDigest ?? ""}:${plannerMutationCount}`,
    plannerDraftPending: hasDraftSession,
    draftMoves: recoveryDraftMoves,
    requested: recoveryReviewRequested,
    onRequestHandled: onRecoveryReviewRequestHandled,
    onLensChange: setRecoveryLens,
    onSaved: handlePlannerMutation,
    stageMoves: stageRecoveryMoves,
    unstageMoves: unstageRecoveryMoves,
    savePlannerDraft: savePlan,
    discardPlannerDraft: clearDraftSession,
  });

  const layoutProps = useCalendarSurfacePresentation({
    saveLoading,
    jumpToTodayBase,
    moveViewWindowBase,
    resolvedFocusedDay,
    stepDays,
    expandedMonthRows,
    draggingEntryKey,
    calendarToday,
    plannerReadOnly,
    onSelectedDayChange,
    setLocalSelectedDay,
    setSelectedEventEntryKey,
    selectedEventEntryKey,
    setCalendarFocusedGoalId,
    calendarFocusedGoalId,
    togglePlannerGoalSelection,
    resetPlannerEntrySelection,
    calendarAsOfDate: context?.asOfDate ?? calendarToday,
    setDayPreview,
    canMutateEntryOnDay,
    getOrderedEntriesForDay,
    getCompletionFactMarkersForDay,
    cells,
    focusedWeekCells,
    dayPreviewInteractions,
    setupRestWeekdays,
    setSetupRestWeekdays,
    hideTasks: calendarHidesTasks || plannerReadOnly,
    onHideTasksChange: setHideTasks,
    setupLoading,
    rebuildBlockedMessage,
    fullResetLoading,
    goalResetLoading,
    openGoals: resetGoalOptions,
    submitSetup,
    rebuildSchedule,
    resetPlanFully,
    resetPlanForGoals,
    updateDraftScheduledDate,
    updateDraftScheduledTimeOverride,
    toggleItemLock,
    navigateToOpenInstance,
    selectedGoalOpenInstances,
    selectedGoalOpenInstanceIndex,
    hasPlannerWarnings,
    warningsDismissed,
    setWarningsDismissed,
    showBlockingLoading: loading && context === null,
    error,
    plannerWarningBannerCopy,
    warningsOpen,
    setWarningsOpen,
    invalidLockGoalSummaries,
    invalidLockGoalCount,
    totalInvalidLockSessionCount,
    warningSuggestedNextSteps,
    eligibilityNotices,
    canResetPlan,
    resetLoading,
    loading,
    resetPlan,
    setSettingsOpen,
    hasDraftSession,
    canShowSaveAction,
    draftSaveBlockedMessage,
    context,
    draftSaveWindow,
    hasUnsavedPlannerChanges,
    draftSaveBlocked,
    viewMode,
    goalViewOpen,
    goalViewVisible,
    onGoalViewOpenChange: (open) => {
      setGoalViewOpen(open);
      if (open) setGoalViewAnchorDate(null);
      onGoalTimelineOpenChange?.(open);
    },
    onGoalTimelineRetry: () => { void loadContext(); },
    onGoalTimelineVisibleDateChange: (date) => {
      const window = buildGoalViewWindow(goalViewAnchorDate ?? calendarToday);
      // Keep a generous buffer on both sides; scroll events do not request every date.
      if (date < addDaysToDateString(window.start, 7) || date > addDaysToDateString(window.end, -21)) {
        setGoalViewAnchorDate(date);
        onMonthChange(date.slice(0, 7), "replace");
      }
    },
    goalViewSessions,
    goalViewWindow,
    onGoalViewMoveSession: updateDraftScheduledDate,
    searchQuery,
    savePlan,
    discardDraftChanges,
    setCalendarViewMode,
    setFiltersOpen,
    setSearchQuery,
    partnerOverlayError,
    partnerLabel,
    viewerSubject,
    partnerSubject,
    duoScope,
    month,
    previousWindowAriaLabel,
    nextWindowAriaLabel,
    fixedViewHeadingWidthCh,
    viewHeading,
    showTodayShortcut,
    setExpandedMonthRows,
    getDragEntryLabel,
    getDragDayLabel,
    renderEntryDragOverlay,
    handleDndEntryDragStart,
    handleDndEntryDragOver,
    handleDndEntryDragEnd,
    handleDndEntryDragCancel,
    focusedDay,
    focusedDayEntries,
    focusedDayCompletionFactMarkers,
    mutationLoadingKey,
    optimisticCompletionFacts,
    canMutatePlanItems,
    toggleDateFact,
    pointerPressActiveRef,
    calendarGridViewportRef,
    handleCalendarGridViewportScroll,
    weekdayLabels,
    multiMonthGridScrollRef,
    handleMonthScopedGridScroll,
    dayPreview,
    dayPreviewRef,
    pointerInsideDayPreviewRef,
    previewDayEntries,
    previewDayCompletionFactMarkers,
    openMoveDialogForDay,
    onConfirmDraftMove: confirmStagedDraftMove,
    onCancelDraftMove: cancelStagedDraftMove,
    setExpandedPreviewDay,
    clearHoverPreviewTimer,
    clearHoverPreviewCloseTimer,
    expandedPreviewDay,
    expandedPreviewEntries,
    expandedPreviewCompletionFactMarkers,
    contractExpandedPreview,
    moveDialogDay,
    effectiveMoveDialogSourceEntryKey,
    moveDialogSourceOptions,
    closeMoveDialog,
    setMoveDialogSourceEntryKey,
    submitMoveDialog,
    selectedEventEntry,
    selectedEventBaselineUnit,
    selectedEventDraftScheduledDate,
    selectedEventDraftTimeInputValue,
    canNavigateToFirstOpenInstance,
    canNavigateToPreviousOpenInstance,
    canNavigateToNextOpenInstance,
    canNavigateToLastOpenInstance,
    filtersOpen,
    categoryFilters,
    setCategoryFilters,
    goalIdFilters,
    setGoalIdFilters,
    goalFilterOptions,
    effectiveEndMonthFilters,
    endMonthFilters,
    setEndMonthFilters,
    endMonthOptions,
    showCompletedGoals,
    setShowCompletedGoals,
    hideLinkedParents,
    setHideLinkedParents,
    settingsOpen,
    rebuildLoading,
  });

  useReportAppSurfaceReady(Boolean(error) || (context !== null && !loading));

  const persistedUnitKeys = useMemo(
    () => persistedUnscheduledUnitKeys(context?.activePlan),
    [context?.activePlan]
  );

  return (
    <UnscheduledDraftMoveProvider
      workUnits={draftWindowWorkUnits}
      asOfDate={context?.asOfDate ?? null}
      persistedUnitKeys={persistedUnitKeys}
      plannerReady={Boolean(context) && !loading}
      onDraftMove={queueUnscheduledDraftMove}
    >
      <PlannerCalendarSurfaceLayout
        {...layoutProps}
        recoveryMode={recoveryReview.state.reviewing}
        recoveryGoalsOnly={recoveryGoalIds !== null}
        recoveryPrompt={<RecoveryPrompt review={recoveryReview} />}
        recoveryBar={<RecoveryBar review={recoveryReview} />}
        recoveryPanel={
          recoveryReview.state.reviewing && recoveryReview.suggestionsOpen ? (
            <RecoveryReviewPanel review={recoveryReview} />
          ) : null
        }
      />
    </UnscheduledDraftMoveProvider>
  );
}
