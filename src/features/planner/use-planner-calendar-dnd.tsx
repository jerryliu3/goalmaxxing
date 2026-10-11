"use client";

import { format, isValid, parse } from "date-fns";
import {
  useCallback,
  useState,
  type Dispatch,
  type MutableRefObject,
  type SetStateAction,
} from "react";
import type { PlannerDragTarget } from "@/features/planner/calendar-dnd";
import { getEntryCompactTitleWithTime, getEntryDraftPillClasses, isEntryCredited } from "@/features/planner/calendar-format";
import type { PlannerDayDetailEntry } from "@/features/planner/calendar-surface.types";
import { isPlannerTaskCalendarEntry } from "@/features/planner/calendar-task-entries";
import { getGoalVisual, getWorkPillDraftFillStyle, getWorkPillFillStyle } from "@/features/planner/goal-visuals";
import styles from "@/features/planner/calendar-surface.module.css";
import { resolvePlannerDndResolution } from "@/features/planner/planner-dnd-resolution";
import {
  reorderPreviewEntryKeys,
  sameEntryKeyOrder,
} from "@cadence/shared/planner/reorder-preview-entries";

interface UsePlannerCalendarDndArgs {
  entryByKey: Map<string, PlannerDayDetailEntry>;
  entryDayByKey: Map<string, string>;
  getEntriesForDay: (day: string) => PlannerDayDetailEntry[];
  getEntryGoalFirstTitleWithTime: (entry: PlannerDayDetailEntry) => string;
  setPreviewEntryOrderByDay: Dispatch<SetStateAction<Record<string, string[]>>>;
  queueDraftMoveCommand: (args: {
    entry: PlannerDayDetailEntry;
    nextDate: string;
    source: "date_input" | "drag_drop" | "coach";
  }) => boolean;
  rescheduleCalendarTask?: (
    entry: PlannerDayDetailEntry,
    nextDate: string
  ) => Promise<void> | void;
  clearHoverPreviewTimer: () => void;
  pointerPressActiveRef: MutableRefObject<boolean>;
}

export function usePlannerCalendarDnd({
  entryByKey,
  entryDayByKey,
  getEntriesForDay,
  getEntryGoalFirstTitleWithTime,
  setPreviewEntryOrderByDay,
  queueDraftMoveCommand,
  rescheduleCalendarTask,
  clearHoverPreviewTimer,
  pointerPressActiveRef,
}: UsePlannerCalendarDndArgs) {
  const [draggingEntryKey, setDraggingEntryKey] = useState<string | null>(null);

  const clearDragState = useCallback(() => {
    pointerPressActiveRef.current = false;
    setDraggingEntryKey(null);
  }, [pointerPressActiveRef]);

  const getDragEntryLabel = useCallback(
    (entryKey: string) => {
      const entry = entryByKey.get(entryKey);
      return entry ? getEntryCompactTitleWithTime(entry) : "planner session";
    },
    [entryByKey, getEntryGoalFirstTitleWithTime]
  );

  const getDragDayLabel = useCallback((day: string) => {
    const parsedDay = parse(day, "yyyy-MM-dd", new Date());
    if (!isValid(parsedDay)) {
      return day;
    }
    return format(parsedDay, "EEEE, MMMM d");
  }, []);

  const renderEntryDragOverlay = useCallback(
    (entryKey: string) => {
      const entry = entryByKey.get(entryKey);
      if (!entry) {
        return null;
      }
      const visual = getGoalVisual({
        goalId: entry.originalGoalId,
        color: entry.activeGoal?.color ?? null,
        category: entry.activeGoal?.category ?? null,
      });
      const title = getEntryCompactTitleWithTime(entry);
      const credited = isEntryCredited(entry);
      const fillStyle =
        entry.draftDiffKind === "moved_to" || entry.draftDiffKind === "new"
          ? getWorkPillDraftFillStyle(visual.color, entry.draftDiffKind)
          : entry.draftDiffKind
            ? undefined
            : getWorkPillFillStyle(visual.color, credited);
      return (
        <div
          className={`${styles.sessionTile} ${styles.dragTile} border ${getEntryDraftPillClasses({ draftDiffKind: entry.draftDiffKind })}`}
          style={fillStyle}
        >
          <span className="flex min-h-5 items-center truncate type-item leading-snug">{title}</span>
        </div>
      );
    },
    [entryByKey, getEntryGoalFirstTitleWithTime]
  );

  const handleDndEntryDragStart = useCallback(
    (entryKey: string) => {
      pointerPressActiveRef.current = true;
      clearHoverPreviewTimer();
      setDraggingEntryKey(entryKey);
    },
    [clearHoverPreviewTimer, pointerPressActiveRef]
  );

  const reorderPreviewEntriesForDay = useCallback(
    (day: string, activeEntryKey: string, overEntryKey: string) => {
      const entriesForDay = getEntriesForDay(day);
      setPreviewEntryOrderByDay((previous) => {
        const next = reorderPreviewEntryKeys({
          entryKeys: entriesForDay.map(entry => entry.key),
          activeEntryKey,
          overEntryKey,
          existingOrder: previous[day],
        });
        if (!next || sameEntryKeyOrder(previous[day], next)) {
          return previous;
        }
        return {
          ...previous,
          [day]: next,
        };
      });
    },
    [getEntriesForDay, setPreviewEntryOrderByDay]
  );

  const handleDndEntryDragOver = useCallback(
    (_entryKey: string, _target: PlannerDragTarget) => {
      // Do not mutate list order while dragging. dnd-kit's DndContext fires
      // onDragOver from a useEffect on `overId`; rewriting the list changes
      // layout, which changes `overId`, which setStates again (max update depth).
      // Sortable transforms still slide siblings; order commits on drop.
    },
    []
  );

  const handleDndEntryDragEnd = useCallback(
    (entryKey: string, target: PlannerDragTarget) => {
      const label = getDragEntryLabel(entryKey);
      const unchanged = `No move made for ${label}.`;
      const resolution = resolvePlannerDndResolution({
        entryKey,
        target,
        entryByKey,
        entryDayByKey,
      });
      if (resolution.kind === "clear") {
        clearDragState();
        return unchanged;
      }
      if (resolution.kind === "reorder_preview") {
        reorderPreviewEntriesForDay(
          resolution.day,
          resolution.activeEntryKey,
          resolution.overEntryKey
        );
        clearDragState();
        return `Reordered ${label} in this day.`;
      }
      if (isPlannerTaskCalendarEntry(resolution.entry)) {
        if (isEntryCredited(resolution.entry)) {
          clearDragState();
          return unchanged;
        }
        const currentDay = entryDayByKey.get(entryKey);
        clearDragState();
        if (!currentDay || currentDay === resolution.nextDate) {
          return unchanged;
        }
        if (!rescheduleCalendarTask) {
          return unchanged;
        }
        void rescheduleCalendarTask(resolution.entry, resolution.nextDate);
        return `Moving ${label} to ${getDragDayLabel(resolution.nextDate)}.`;
      }
      const accepted = queueDraftMoveCommand({
        entry: resolution.entry,
        nextDate: resolution.nextDate,
        source: "drag_drop",
      });
      clearDragState();
      return accepted
        ? `Move staged for ${label} on ${getDragDayLabel(resolution.nextDate)}. Save plan to confirm.`
        : `Move blocked for ${label}. The session stayed on its previous date.`;
    },
    [
      clearDragState,
      entryByKey,
      entryDayByKey,
      getDragEntryLabel,
      getDragDayLabel,
      queueDraftMoveCommand,
      rescheduleCalendarTask,
      reorderPreviewEntriesForDay,
    ]
  );

  const handleDndEntryDragCancel = useCallback(
    (entryKey: string | null) => {
      void entryKey;
      clearDragState();
    },
    [clearDragState]
  );

  return {
    draggingEntryKey,
    getDragEntryLabel,
    getDragDayLabel,
    renderEntryDragOverlay,
    handleDndEntryDragStart,
    handleDndEntryDragOver,
    handleDndEntryDragEnd,
    handleDndEntryDragCancel,
  };
}
