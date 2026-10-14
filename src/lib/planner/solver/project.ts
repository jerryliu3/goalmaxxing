import { enumerateDates } from "@/lib/planner/dates";
import { compareDateStrings } from "@/lib/goals/periods";
import { cadenceUnitKey } from "@/lib/goals/target-basis";
import { compareCanonicalStrings } from "@/lib/planner/canonical";
import type { GoalAssessment } from "@/lib/planner/assessment";
import {
  getCompiledDateCost,
  type CompiledPolicy,
} from "@/lib/planner/policy";
import {
  computeCadenceIdealDate,
  computeFreshLifetimeIdealDate,
  computeLifetimeIdealDate,
  earliestAdmissibleDate,
} from "@/lib/planner/solver/ideal-dates";
import type { SolverUnit } from "@/lib/planner/solver/types";
import type { PlannerWorkUnit } from "@/lib/planner/work-units";
import type { DateWindow } from "@/lib/planner/dates";
import { plannerUnitOccupiesScheduledDate } from "@/lib/planner/occupancy";

export function projectWorkUnitsToSolver({
  workUnits,
  compiledPolicy,
  assessments,
  completionDatesByGoal = new Map(),
  preserveExistingAssignments = false,
  rebalanceExistingAssignments = false,
  recoverPastPlacements = false,
  draftPinnedDates = {},
  idealDateContextByGoal = new Map(),
  cadenceOpeningPeriodByGoal = new Map(),
}: {
  workUnits: PlannerWorkUnit[];
  compiledPolicy: CompiledPolicy;
  assessments: Map<string, GoalAssessment>;
  completionDatesByGoal?: Map<string, Set<string>>;
  preserveExistingAssignments?: boolean;
  rebalanceExistingAssignments?: boolean;
  recoverPastPlacements?: boolean;
  draftPinnedDates?: Record<string, string>;
  idealDateContextByGoal?: Map<
    string,
    {
      targetCount: number;
      remainingLifetime: DateWindow;
      openingAnchor?: string | null;
    }
  >;
  cadenceOpeningPeriodByGoal?: Map<string, string>;
}): SolverUnit[] {
  const hasDraftPin = (unit: PlannerWorkUnit) =>
    draftPinnedDates[`${unit.originalGoalId}:${unit.unitKey}`] !== undefined;
  const sitsBeforePlacementWindow = (unit: PlannerWorkUnit) =>
    unit.scheduledDate !== null &&
    unit.placementWindow !== null &&
    compareDateStrings(unit.scheduledDate, unit.placementWindow.start) < 0;
  // Preparation runs in 12-month chunks that move with the month, and a cadence
  // week belongs to the chunk holding most of its days. When a boundary moves
  // onto a week already planned, its later days fall outside this chunk's
  // placement window. Soft-locking such a date is an invalid lock that blocks
  // the whole goal, so leave it free; prepare still keeps the persisted date.
  const sitsAfterPlacementWindow = (unit: PlannerWorkUnit) =>
    unit.scheduledDate !== null &&
    unit.placementWindow !== null &&
    compareDateStrings(unit.scheduledDate, unit.placementWindow.end) > 0;
  /**
   * Recovery releases a stale placement so the solver can re-place it. Only an
   * uncredited, unlocked, unpinned unit that still has a placement window
   * qualifies: a lapsed cadence period or a passed goal deadline leaves no
   * window, so those stay where they are and remain missed.
   */
  const isRecoverablePastPlacement = (unit: PlannerWorkUnit) =>
    recoverPastPlacements &&
    !unit.locked &&
    !hasDraftPin(unit) &&
    unit.creditState === "uncredited" &&
    sitsBeforePlacementWindow(unit);
  const resolveLockedDate = (unit: PlannerWorkUnit) => {
    if (unit.locked) {
      return unit.scheduledDate;
    }
    const pinnedDate = draftPinnedDates[`${unit.originalGoalId}:${unit.unitKey}`];
    if (pinnedDate !== undefined) {
      return pinnedDate;
    }
    if (isRecoverablePastPlacement(unit) || sitsAfterPlacementWindow(unit)) {
      return null;
    }
    // Calendar-open prepare freezes unlocked persisted dates. Explicit rebuild
    // (and non-preserve solves) keep them movable via previousDate so clustered
    // deadline_total sessions can spread into open days.
    if (preserveExistingAssignments && !rebalanceExistingAssignments) {
      return unit.scheduledDate;
    }
    return null;
  };
  // Preserve-mode placements before the active window (asOfDate moved forward)
  // are already fixed. Leave them out of the solver instead of soft-locking a
  // date the placement window no longer admits.
  const isFixedPreservedPastPlacement = (unit: PlannerWorkUnit) => {
    if (!preserveExistingAssignments || unit.locked) {
      return false;
    }
    if (hasDraftPin(unit) || isRecoverablePastPlacement(unit)) {
      return false;
    }
    return sitsBeforePlacementWindow(unit);
  };
  const isProjectable = (unit: PlannerWorkUnit) =>
    (unit.classification === "open" ||
      unit.classification === "future") &&
    unit.placementWindow !== null &&
    !isFixedPreservedPastPlacement(unit);
  const reservedDatesByGoal = new Map<string, Set<string>>();
  for (const unit of workUnits) {
    if (isProjectable(unit) || !plannerUnitOccupiesScheduledDate(unit)) {
      continue;
    }
    const reserved =
      reservedDatesByGoal.get(unit.originalGoalId) ?? new Set<string>();
    reserved.add(unit.scheduledDate);
    reservedDatesByGoal.set(unit.originalGoalId, reserved);
  }
  for (const [goalId, dates] of completionDatesByGoal) {
    const reserved = reservedDatesByGoal.get(goalId) ?? new Set<string>();
    for (const date of dates) {
      reserved.add(date);
    }
    reservedDatesByGoal.set(goalId, reserved);
  }
  const projected = workUnits
    .filter(isProjectable)
    .map((unit) => {
      if (unit.locked && unit.scheduledDate === null) {
        throw new Error(`Locked unit ${unit.unitKey} has no scheduled date.`);
      }
      const candidateDates = enumerateDates(unit.placementWindow!).filter(
        (date) => !reservedDatesByGoal.get(unit.originalGoalId)?.has(date)
      );
      return {
        source: unit,
        candidateDates,
      };
    });

  const byGoal = new Map<string, typeof projected>();
  for (const entry of projected) {
    const existing = byGoal.get(entry.source.originalGoalId) ?? [];
    existing.push(entry);
    byGoal.set(entry.source.originalGoalId, existing);
  }

  const solverUnits: SolverUnit[] = [];
  for (const goalId of Array.from(byGoal.keys()).sort()) {
    const entries = (byGoal.get(goalId) ?? []).sort((left, right) => {
      if (left.source.ordinal !== right.source.ordinal) {
        return left.source.ordinal - right.source.ordinal;
      }
      return compareCanonicalStrings(
        left.source.unitKey,
        right.source.unitKey
      );
    });
    const openingPeriodKey = cadenceOpeningPeriodByGoal.get(goalId) ?? null;
    const openingEntry = openingPeriodKey
      ? entries.find(
          (entry) =>
            entry.source.kind === "cadence" &&
            entry.source.periodKey === openingPeriodKey &&
            entry.source.unitKey === cadenceUnitKey(openingPeriodKey, 1)
        )
      : undefined;
    const cadenceOpeningAnchor = openingEntry
      ? earliestAdmissibleDate(openingEntry.candidateDates, (date) =>
          getCompiledDateCost(
            compiledPolicy,
            date,
            openingEntry.source.restEligible
          )
        )
      : null;
    entries.forEach((entry) => {
      const idealDate =
        entry.source.kind === "cadence"
          ? (() => {
              if (
                cadenceOpeningAnchor &&
                entry.source.periodKey === openingPeriodKey &&
                entry.source.unitKey === openingEntry?.source.unitKey
              ) {
                return cadenceOpeningAnchor;
              }
              const laterCandidates =
                cadenceOpeningAnchor &&
                entry.source.periodKey === openingPeriodKey
                  ? entry.candidateDates.filter(
                      (date) => date > cadenceOpeningAnchor
                    )
                  : entry.candidateDates;
              return computeCadenceIdealDate({
                goalId,
                periodKey: entry.source.periodKey!,
                candidateDates:
                  laterCandidates.length > 0
                    ? laterCandidates
                    : entry.candidateDates,
              });
            })()
          : (() => {
              const context = idealDateContextByGoal.get(goalId);
              if (!context) {
                return null;
              }
              if (context.openingAnchor) {
                return computeFreshLifetimeIdealDate({
                  goalId,
                  ordinal: entry.source.ordinal,
                  targetCount: context.targetCount,
                  openingAnchor: context.openingAnchor,
                  lifetimeEnd: context.remainingLifetime.end,
                  candidateDates: entry.candidateDates,
                });
              }
              return computeLifetimeIdealDate({
                goalId,
                ordinal: entry.source.ordinal,
                targetCount: context.targetCount,
                remainingLifetime: context.remainingLifetime,
                candidateDates: entry.candidateDates,
              });
            })();
      solverUnits.push({
        unitKey: entry.source.unitKey,
        goalId,
        kind: entry.source.kind,
        ordinal: entry.source.ordinal,
        candidateDates: entry.candidateDates,
        previousDate: entry.source.scheduledDate,
        lockedDate: resolveLockedDate(entry.source),
        idealDate,
        dateCosts: Object.fromEntries(
          entry.candidateDates.map((date) => [
            date,
            getCompiledDateCost(
              compiledPolicy,
              date,
              entry.source.restEligible
            ),
          ])
        ),
        estimatedMinutes:
          assessments.get(goalId)?.estimatedMinutesPerSession ?? 30,
      });
    });
  }

  return solverUnits;
}
