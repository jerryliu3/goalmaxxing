"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { plannerNotice } from "@/features/planner/planner-notice";
import type { PlannerWorkUnit } from "@/features/planner/calendar-surface.types";
import type { Goal } from "@/lib/goals/types";
import { dateIsInWindow } from "@/lib/planner/dates";

export interface UnscheduledDraftMove {
  goalId: string;
  unitKey: string;
  sourceDate: string;
  scheduledDate: string;
}

export type UnscheduledSessionReadiness =
  | "loading"
  | "ready"
  | "awaiting_sessions";

interface UnscheduledDraftMoveContextValue {
  movingGoalId: string | null;
  /** Planner context/prepare has settled enough to trust session discovery. */
  plannerReady: boolean;
  canMoveGoalToDate: (goalId: string, targetDate: string) => boolean;
  sessionReadinessForGoal: (
    goalId: string,
    targetDate: string
  ) => UnscheduledSessionReadiness;
  moveGoalToDate: (goal: Goal, targetDate: string) => Promise<boolean>;
  /** Earliest persisted upcoming session date in the loaded window, if known. */
  firstPlannedDateForGoal: (goalId: string) => string | null;
}

export interface UnscheduledDraftMoveRequest {
  goalId: string;
  targetDate: string;
  goalStartDate: string;
  goalEndDate: string | null;
  localMove: UnscheduledDraftMove | null;
}

const UnscheduledDraftMoveContext =
  createContext<UnscheduledDraftMoveContextValue | null>(null);

function unitOrdinal(unit: PlannerWorkUnit) {
  const match = /:([1-9][0-9]*)$/.exec(unit.unitKey);
  return match ? Number(match[1]) : Number.MAX_SAFE_INTEGER;
}

function selectCadenceUnit(
  candidates: PlannerWorkUnit[],
  targetDate: string
) {
  const scheduled = candidates.filter(
    (unit): unit is PlannerWorkUnit & { scheduledDate: string } =>
      unit.scheduledDate !== null
  );
  const pastOrSame = scheduled.filter(
    (unit) => unit.scheduledDate <= targetDate
  );
  const dateCandidates = pastOrSame.length > 0 ? pastOrSame : scheduled;
  return [...dateCandidates].sort((left, right) => {
    const byDate =
      pastOrSame.length > 0
        ? right.scheduledDate.localeCompare(left.scheduledDate)
        : left.scheduledDate.localeCompare(right.scheduledDate);
    return byDate !== 0
      ? byDate
      : unitOrdinal(left) - unitOrdinal(right) ||
          left.unitKey.localeCompare(right.unitKey);
  })[0] ?? null;
}

/** `${originalGoalId}:${unitKey}` keys for sessions that exist on the active plan. */
export function persistedUnscheduledUnitKeys(
  activePlan: {
    goals: Array<{ id: string; original_goal_id: string }>;
    items: Array<{ plan_goal_id: string; unit_key: string }>;
  } | null
    | undefined
): Set<string> {
  if (!activePlan) {
    return new Set();
  }
  const originalByPlanGoalId = new Map(
    activePlan.goals.map((goal) => [goal.id, goal.original_goal_id])
  );
  const keys = new Set<string>();
  for (const item of activePlan.items) {
    const originalGoalId = originalByPlanGoalId.get(item.plan_goal_id);
    if (originalGoalId) {
      keys.add(`${originalGoalId}:${item.unit_key}`);
    }
  }
  return keys;
}

/**
 * Selects the earliest incomplete persisted session that can be explicitly
 * moved into an unscheduled current/future day, including overdue sessions. This is a planning
 * action only; it never creates a completion fact.
 *
 * When `persistedUnitKeys` is provided, preview-only ghost placements are ignored so
 * goal creation cannot disagree with planner-session generation.
 */
export function selectUnscheduledDraftMove({
  goalId,
  targetDate,
  workUnits,
  persistedUnitKeys,
}: {
  goalId: string;
  targetDate: string;
  workUnits: PlannerWorkUnit[];
  persistedUnitKeys?: ReadonlySet<string> | null;
}): UnscheduledDraftMove | null {
  const candidates = workUnits.filter(
    (unit) =>
      unit.originalGoalId === goalId &&
      unit.creditState === "uncredited" &&
      unit.classification !== "satisfied_elsewhere" &&
      !unit.locked &&
      (!unit.creditWindow || dateIsInWindow(targetDate, unit.creditWindow)) &&
      (!persistedUnitKeys ||
        persistedUnitKeys.has(`${goalId}:${unit.unitKey}`))
  );
  const onDate = candidates.find((unit) => unit.scheduledDate === targetDate);
  const selected = onDate
    ? onDate
    : candidates[0]?.kind === "cadence"
      ? selectCadenceUnit(candidates, targetDate)
      : [...candidates].sort(
          (left, right) =>
            unitOrdinal(left) - unitOrdinal(right) ||
            left.unitKey.localeCompare(right.unitKey)
        )[0] ?? null;
  const moveWindow = selected?.draftMoveWindow ?? selected?.placementWindow;
  return selected?.scheduledDate &&
    selected.scheduledDate !== targetDate &&
    moveWindow &&
    dateIsInWindow(targetDate, moveWindow)
    ? {
        goalId,
        unitKey: selected.unitKey,
        sourceDate: selected.scheduledDate,
        scheduledDate: targetDate,
      }
    : null;
}

export function UnscheduledDraftMoveProvider({
  workUnits,
  asOfDate,
  persistedUnitKeys = null,
  plannerReady = true,
  onDraftMove,
  children,
}: {
  workUnits: PlannerWorkUnit[];
  asOfDate: string | null;
  /** When set, local move offers only sessions backed by active-plan items. */
  persistedUnitKeys?: ReadonlySet<string> | null;
  /** False while planner context/prepare is still settling after create/reload. */
  plannerReady?: boolean;
  onDraftMove: (request: UnscheduledDraftMoveRequest) => Promise<boolean>;
  children: ReactNode;
}) {
  const [movingGoalId, setMovingGoalId] = useState<string | null>(null);
  const selectMove = useCallback(
    (goalId: string, targetDate: string) => {
      if (!asOfDate || targetDate < asOfDate) {
        return null;
      }
      return selectUnscheduledDraftMove({
        goalId,
        targetDate,
        workUnits,
        persistedUnitKeys,
      });
    },
    [asOfDate, persistedUnitKeys, workUnits]
  );
  const firstPlannedDateForGoal = useCallback(
    (goalId: string) => {
      const dates = workUnits
        .filter(
          (unit) =>
            unit.originalGoalId === goalId &&
            unit.scheduledDate &&
            unit.creditState === "uncredited" &&
            (!persistedUnitKeys ||
              persistedUnitKeys.has(`${goalId}:${unit.unitKey}`))
        )
        .map((unit) => unit.scheduledDate as string)
        .sort((left, right) => left.localeCompare(right));
      return dates[0] ?? null;
    },
    [persistedUnitKeys, workUnits]
  );
  const sessionReadinessForGoal = useCallback(
    (goalId: string, targetDate: string): UnscheduledSessionReadiness => {
      if (!asOfDate || targetDate < asOfDate) {
        return "awaiting_sessions";
      }
      if (!plannerReady || movingGoalId === goalId) {
        return "loading";
      }
      // Local persisted move is ready immediately. Cross-month discovery stays
      // available for goals whose sessions sit outside this window — the click
      // path prepares/retries when generation has not finished yet.
      if (selectMove(goalId, targetDate)) {
        return "ready";
      }
      return "ready";
    },
    [asOfDate, movingGoalId, plannerReady, selectMove]
  );
  const canMoveGoalToDate = useCallback(
    (goalId: string, targetDate: string) =>
      sessionReadinessForGoal(goalId, targetDate) === "ready",
    [sessionReadinessForGoal]
  );
  const moveGoalToDate = useCallback(
    async (goal: Goal, targetDate: string) => {
      if (
        !asOfDate ||
        targetDate < asOfDate ||
        movingGoalId ||
        !plannerReady
      ) {
        return false;
      }
      setMovingGoalId(goal.id);
      try {
        const moved = await onDraftMove({
          goalId: goal.id,
          targetDate,
          goalStartDate: goal.start_date,
          goalEndDate: goal.end_date,
          localMove: selectMove(goal.id, targetDate),
        });
        if (moved) {
          plannerNotice.success(
            "Session moved into the plan draft. Save the plan to confirm it."
          );
        }
        return moved;
      } finally {
        setMovingGoalId(null);
      }
    },
    [asOfDate, movingGoalId, onDraftMove, plannerReady, selectMove]
  );
  const value = useMemo(
    () => ({
      movingGoalId,
      plannerReady,
      canMoveGoalToDate,
      sessionReadinessForGoal,
      moveGoalToDate,
      firstPlannedDateForGoal,
    }),
    [
      canMoveGoalToDate,
      firstPlannedDateForGoal,
      moveGoalToDate,
      movingGoalId,
      plannerReady,
      sessionReadinessForGoal,
    ]
  );
  return (
    <UnscheduledDraftMoveContext.Provider value={value}>
      {children}
    </UnscheduledDraftMoveContext.Provider>
  );
}

export function useUnscheduledDraftMove() {
  return useContext(UnscheduledDraftMoveContext);
}
