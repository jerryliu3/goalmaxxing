import { ApiRouteError } from "@/lib/api/route";
import { getDateInTimezone } from "@/lib/dates/timezone";
import { normalizeWeekStartsOn } from "@/lib/dates/week-start";
import { isFeatureEnabled } from "@/lib/feature-flags";
import { getExpectedCadencePeriodCount } from "@/lib/goals/admissible";
import type { GoalLifecycle, GoalOutcome } from "@/lib/goals/lifecycle";
import {
  addDaysToDateString,
  compareDateStrings,
  differenceInDateStrings,
  getAnchoredPeriod,
  type WeeklyAnchorContext,
} from "@/lib/goals/periods";
import { getGoalProgressSnapshot } from "@/lib/goals/progress";
import type { Completion, Goal, RecurrenceInterval } from "@/lib/goals/types";
import { createDefaultAssessment, type GoalAssessment } from "@/lib/planner/assessment";
import { loadPlannerPreparationSnapshot, type PlannerItemRow } from "@/lib/planner/context-loader";
import { findRecoverable } from "@/lib/planner/recovery/model";
import {
  annotatePlannerSessions,
  buildRecoverySnapshot,
  type RecoveryDismissal,
} from "@/lib/planner/recovery/snapshot";
import { getGoalRequirement, type GoalRequirement } from "@/lib/planner/requirements";
import {
  buildPlannerGoalLockSignature,
  computePlannerUnplaceablePolicyFingerprint,
  isPlannerGoalUnplaceableRecordValid,
  type PlannerGoalUnplaceableRecord,
} from "@/lib/planner/unplaceable";
import { buildPreparationWindows } from "@/lib/planner/preparation-windows";
import { createDefaultPlannerPolicy, plannerPolicySchema } from "@/lib/planner/policy";
import { requireTeamPartner } from "@/lib/social/team";

export const DEFAULT_FORECAST_HORIZONS_DAYS = [1, 7, 30, 90] as const;
export const MAX_FORECAST_HORIZON_DAYS = 730;
export const MAX_FORECAST_HORIZONS = 6;

export type ForecastRiskStatus =
  | "achieved"
  | "ended"
  | "archived"
  | "unplaceable"
  | "at_risk"
  | "behind"
  | "on_track";

export interface GoalForecastFilter {
  endDateBefore?: string;
  endDateAfter?: string;
  endingWithinDays?: number;
  category?: string;
  lifecycle?: GoalLifecycle;
  includeArchived?: boolean;
  includeUnscheduledOnly?: boolean;
}

export interface GoalHorizonBreakdown {
  days: number;
  label: string;
  endDate: string;
  endingInHorizon: boolean;
  activeInHorizon: boolean;
  scheduledCount: number | null;
  estimatedScheduledMinutes: number | null;
}

export interface GoalForecastItem {
  goalId: string;
  title: string;
  category: string;
  startDate: string;
  endDate: string | null;
  frequencyType: Goal["frequency_type"];
  recurrenceInterval: RecurrenceInterval | null;
  requirementKind: GoalRequirement["kind"];
  targetBasis: Goal["target_basis"];
  lifecycle: GoalLifecycle;
  outcome: GoalOutcome;
  horizonBucket: string;
  endingWithinHorizons: number[];
  activeInHorizons: number[];
  daysUntilStart: number | null;
  daysRemaining: number | null;
  creditedUnitCount: number;
  expectedUnitCount: number;
  percent: number;
  remainingRequiredUnits: number | null;
  currentPeriodRemainingUnits: number | null;
  requiredPacePerWeek: number | null;
  estimatedMinutesPerSession: number;
  scheduledUpcomingCount: number | null;
  missedRecoverableCount: number | null;
  unscheduledNeededCount: number | null;
  riskStatus: ForecastRiskStatus;
  horizonBreakdown: GoalHorizonBreakdown[];
}

export interface ForecastHorizonSummary {
  days: number;
  label: string;
  startDate: string;
  endDate: string;
  endingGoalCount: number;
  activeGoalCount: number;
  scheduledSessionCount: number | null;
  estimatedScheduledMinutes: number | null;
  atRiskGoalCount: number;
  behindGoalCount: number;
  unscheduledGoalCount: number | null;
}

export interface GoalForecastResult {
  asOfDate: string;
  timezone: string;
  weekStartsOn: number;
  subjectUserId: string;
  plannerVisibility: "full" | "none";
  horizonsDays: number[];
  horizons: ForecastHorizonSummary[];
  goals: GoalForecastItem[];
}

export function normalizeForecastHorizons(horizonsDays?: readonly number[]): number[] {
  const source = horizonsDays && horizonsDays.length > 0 ? horizonsDays : DEFAULT_FORECAST_HORIZONS_DAYS;
  const unique = Array.from(new Set(source))
    .filter((days) => Number.isInteger(days) && days >= 1 && days <= MAX_FORECAST_HORIZON_DAYS)
    .sort((left, right) => left - right)
    .slice(0, MAX_FORECAST_HORIZONS);
  return unique.length > 0 ? unique : [...DEFAULT_FORECAST_HORIZONS_DAYS];
}

function resolveHorizonBucket(
  goal: Goal,
  asOfDate: string,
  horizons: Array<{ days: number; label: string; endDate: string }>
): string {
  if (goal.end_date === null) {
    return "ongoing";
  }
  if (compareDateStrings(goal.end_date, asOfDate) < 0) {
    return "ended";
  }
  const match = horizons.find((horizon) => compareDateStrings(goal.end_date!, horizon.endDate) <= 0);
  return match ? match.label : "beyond_max_horizon";
}

function computeRiskStatus({
  lifecycle,
  outcome,
  isUnplaceable,
  daysRemaining,
  remainingRequiredUnits,
  missedRecoverableCount,
  unscheduledNeededCount,
}: {
  lifecycle: GoalLifecycle;
  outcome: GoalOutcome;
  isUnplaceable: boolean;
  daysRemaining: number | null;
  remainingRequiredUnits: number | null;
  missedRecoverableCount: number | null;
  unscheduledNeededCount: number | null;
}): ForecastRiskStatus {
  if (lifecycle === "archived") return "archived";
  if (outcome === "achieved") return "achieved";
  if (lifecycle === "ended") return "ended";
  if (isUnplaceable) return "unplaceable";
  if (
    daysRemaining !== null &&
    daysRemaining > 0 &&
    remainingRequiredUnits !== null &&
    remainingRequiredUnits > daysRemaining
  ) {
    return "at_risk";
  }
  if ((unscheduledNeededCount ?? 0) > 0 && daysRemaining !== null && daysRemaining <= 7) {
    return "at_risk";
  }
  if ((missedRecoverableCount ?? 0) > 0 || (unscheduledNeededCount ?? 0) > 0) {
    return "behind";
  }
  return "on_track";
}

function groupByGoalId<T>(items: T[], getGoalId: (item: T) => string): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const item of items) {
    const id = getGoalId(item);
    const list = map.get(id) ?? [];
    list.push(item);
    map.set(id, list);
  }
  return map;
}

/**
 * Computes deterministic goal horizon buckets, workload, pace, and risk
 * projections from canonical goal, completion, and planner state.
 */
export function buildGoalForecast({
  goals,
  completions,
  persistedItems = [],
  dismissals = [],
  unplaceableGoalIds = new Set<string>(),
  assessments = new Map<string, GoalAssessment>(),
  restWeekdays = [],
  blackoutRanges = [],
  asOfDate,
  timezone,
  weekStartsOn,
  subjectUserId,
  plannerVisibility,
  horizonsDays,
  filter = {},
}: {
  goals: Goal[];
  completions: Completion[];
  persistedItems?: Pick<PlannerItemRow, "goal_id" | "unit_key" | "scheduled_date" | "locked">[];
  dismissals?: RecoveryDismissal[];
  unplaceableGoalIds?: ReadonlySet<string>;
  assessments?: ReadonlyMap<string, GoalAssessment>;
  restWeekdays?: number[];
  blackoutRanges?: Array<{ start: string; end: string }>;
  asOfDate: string;
  timezone: string;
  weekStartsOn: number;
  subjectUserId: string;
  plannerVisibility: "full" | "none";
  horizonsDays?: readonly number[];
  filter?: GoalForecastFilter;
}): GoalForecastResult {
  const normalizedHorizons = normalizeForecastHorizons(horizonsDays);
  const horizonWindows = normalizedHorizons.map((days) => ({
    days,
    label: `${days}d`,
    endDate: addDaysToDateString(asOfDate, days - 1),
  }));
  const normalizedWeekStartsOn = normalizeWeekStartsOn(weekStartsOn);
  const weeklyAnchor: WeeklyAnchorContext = { weekStartsOn: normalizedWeekStartsOn };
  const completionsByGoal = groupByGoalId(completions, (completion) => completion.goal_id);

  const annotatedSessions =
    plannerVisibility === "full"
      ? annotatePlannerSessions({
          goals,
          completions,
          items: persistedItems,
          asOfDate,
          weekStartsOn: normalizedWeekStartsOn,
        })
      : [];
  const sessionsByGoal = groupByGoalId(annotatedSessions, (session) => session.goalId);

  const recoverableByGoal = new Map<string, number>();
  if (plannerVisibility === "full") {
    const recoverySnapshot = buildRecoverySnapshot({
      goals,
      sessions: annotatedSessions,
      completions,
      dismissals,
      restWeekdays,
      blackoutRanges,
      today: asOfDate,
    });
    for (const item of findRecoverable(recoverySnapshot)) {
      recoverableByGoal.set(item.goal.id, (recoverableByGoal.get(item.goal.id) ?? 0) + 1);
    }
  }

  const allItems: GoalForecastItem[] = goals
    .filter((goal) => !goal.is_deleted)
    .map((goal) => {
      const goalCompletions = completionsByGoal.get(goal.id) ?? [];
      const requirement = getGoalRequirement(goal);
      const progress = getGoalProgressSnapshot(goal, goalCompletions, asOfDate, { weeklyAnchor });
      const estimatedMinutesPerSession =
        assessments.get(goal.id)?.estimatedMinutesPerSession ??
        createDefaultAssessment(goal).estimatedMinutesPerSession;

      const daysUntilStart =
        compareDateStrings(asOfDate, goal.start_date) < 0
          ? differenceInDateStrings(goal.start_date, asOfDate)
          : null;
      const daysRemaining =
        goal.end_date !== null
          ? differenceInDateStrings(goal.end_date, asOfDate) + 1
          : null;

      let remainingRequiredUnits: number | null = null;
      let currentPeriodRemainingUnits: number | null = null;
      let currentPeriodEnd: string | null = null;
      if (requirement.kind === "cadence") {
        const isLive = progress.lifecycle === "active";
        const currentPeriod = isLive
          ? getAnchoredPeriod(goal.start_date, requirement.interval, asOfDate, weeklyAnchor)
          : null;
        currentPeriodEnd = currentPeriod?.end ?? null;
        currentPeriodRemainingUnits = isLive
          ? Math.max(
              0,
              (progress.currentPeriodTarget ?? requirement.targetCount) - progress.currentPeriodCompletionCount
            )
          : 0;
        if (goal.end_date !== null) {
          if (progress.lifecycle === "ended" || progress.lifecycle === "archived") {
            remainingRequiredUnits = 0;
          } else {
            const totalPeriods = getExpectedCadencePeriodCount(goal, {
              asOfDate: goal.end_date,
              weeklyAnchor,
            });
            const futurePeriods = currentPeriod
              ? Math.max(0, totalPeriods - (currentPeriod.index + 1))
              : totalPeriods;
            remainingRequiredUnits = currentPeriodRemainingUnits + futurePeriods * requirement.targetCount;
          }
        }
      } else {
        remainingRequiredUnits = Math.max(0, progress.expectedUnitCount - progress.creditedUnitCount);
      }

      const requiredPacePerWeek =
        requirement.kind === "cadence" && requirement.interval === "weekly"
          ? requirement.targetCount
          : remainingRequiredUnits !== null && daysRemaining !== null && daysRemaining > 0
            ? Number(((remainingRequiredUnits / daysRemaining) * 7).toFixed(2))
            : null;

      const goalSessions = sessionsByGoal.get(goal.id) ?? [];
      const upcomingOpenSessions =
        plannerVisibility === "full"
          ? goalSessions.filter((session) => !session.credited && compareDateStrings(session.date, asOfDate) >= 0)
          : [];
      const scheduledUpcomingCount =
        plannerVisibility === "full" ? upcomingOpenSessions.length : null;
      const missedRecoverableCount =
        plannerVisibility === "full" ? recoverableByGoal.get(goal.id) ?? 0 : null;

      let unscheduledNeededCount: number | null = null;
      if (plannerVisibility === "full") {
        if (requirement.kind === "cadence") {
          const placedInCurrentPeriod = currentPeriodEnd
            ? upcomingOpenSessions.filter(
                (session) => compareDateStrings(session.date, currentPeriodEnd!) <= 0
              ).length
            : 0;
          unscheduledNeededCount =
            progress.lifecycle !== "active" || progress.placementTerminal || progress.periodSatisfied
              ? 0
              : Math.max(0, (currentPeriodRemainingUnits ?? 0) - placedInCurrentPeriod);
        } else {
          unscheduledNeededCount = progress.placementTerminal
            ? 0
            : Math.max(0, (remainingRequiredUnits ?? 0) - upcomingOpenSessions.length);
        }
      }

      const horizonBreakdown: GoalHorizonBreakdown[] = horizonWindows.map((horizon) => {
        const endingInHorizon =
          goal.end_date !== null &&
          compareDateStrings(goal.end_date, asOfDate) >= 0 &&
          compareDateStrings(goal.end_date, horizon.endDate) <= 0;
        const activeInHorizon =
          goal.archived_at === null &&
          compareDateStrings(goal.start_date, horizon.endDate) <= 0 &&
          (goal.end_date === null || compareDateStrings(goal.end_date, asOfDate) >= 0);
        const scheduledInHorizon =
          plannerVisibility === "full"
            ? upcomingOpenSessions.filter(
                (session) => compareDateStrings(session.date, horizon.endDate) <= 0
              ).length
            : null;
        return {
          days: horizon.days,
          label: horizon.label,
          endDate: horizon.endDate,
          endingInHorizon,
          activeInHorizon,
          scheduledCount: scheduledInHorizon,
          estimatedScheduledMinutes:
            scheduledInHorizon !== null ? scheduledInHorizon * estimatedMinutesPerSession : null,
        };
      });

      const riskStatus = computeRiskStatus({
        lifecycle: progress.lifecycle,
        outcome: progress.outcome,
        isUnplaceable: unplaceableGoalIds.has(goal.id),
        daysRemaining,
        remainingRequiredUnits,
        missedRecoverableCount,
        unscheduledNeededCount,
      });

      return {
        goalId: goal.id,
        title: goal.title,
        category: goal.category,
        startDate: goal.start_date,
        endDate: goal.end_date,
        frequencyType: goal.frequency_type,
        recurrenceInterval: goal.recurrence_interval,
        requirementKind: requirement.kind,
        targetBasis: goal.target_basis,
        lifecycle: progress.lifecycle,
        outcome: progress.outcome,
        horizonBucket: resolveHorizonBucket(goal, asOfDate, horizonWindows),
        endingWithinHorizons: horizonBreakdown.filter((entry) => entry.endingInHorizon).map((entry) => entry.days),
        activeInHorizons: horizonBreakdown.filter((entry) => entry.activeInHorizon).map((entry) => entry.days),
        daysUntilStart,
        daysRemaining,
        creditedUnitCount: progress.creditedUnitCount,
        expectedUnitCount: progress.expectedUnitCount,
        percent: Number(progress.percent.toFixed(2)),
        remainingRequiredUnits,
        currentPeriodRemainingUnits,
        requiredPacePerWeek,
        estimatedMinutesPerSession,
        scheduledUpcomingCount,
        missedRecoverableCount,
        unscheduledNeededCount,
        riskStatus,
        horizonBreakdown,
      };
    });

  const endingCutoff = filter.endingWithinDays
    ? addDaysToDateString(asOfDate, filter.endingWithinDays - 1)
    : null;

  const filtered = allItems
    .filter((item) => {
      if (!filter.includeArchived && item.lifecycle === "archived") return false;
      if (filter.lifecycle && item.lifecycle !== filter.lifecycle) return false;
      if (filter.category && item.category.toLowerCase() !== filter.category.toLowerCase()) return false;
      if (filter.endDateBefore && (!item.endDate || compareDateStrings(item.endDate, filter.endDateBefore) > 0)) return false;
      if (filter.endDateAfter && (!item.endDate || compareDateStrings(item.endDate, filter.endDateAfter) < 0)) return false;
      if (endingCutoff && (!item.endDate || compareDateStrings(item.endDate, asOfDate) < 0 || compareDateStrings(item.endDate, endingCutoff) > 0)) return false;
      if (filter.includeUnscheduledOnly && (item.unscheduledNeededCount ?? 0) === 0) return false;
      return true;
    })
    .sort((left, right) => {
      if (left.endDate && right.endDate) return left.endDate.localeCompare(right.endDate) || left.title.localeCompare(right.title);
      if (left.endDate) return -1;
      if (right.endDate) return 1;
      return left.title.localeCompare(right.title) || left.goalId.localeCompare(right.goalId);
    });

  const horizons: ForecastHorizonSummary[] = horizonWindows.map((horizon, index) => {
    const activeItems = filtered.filter((item) => item.horizonBreakdown[index]?.activeInHorizon);
    const endingItems = filtered.filter((item) => item.horizonBreakdown[index]?.endingInHorizon);
    const scheduledSessionCount =
      plannerVisibility === "full"
        ? filtered.reduce((sum, item) => sum + (item.horizonBreakdown[index]?.scheduledCount ?? 0), 0)
        : null;
    const estimatedScheduledMinutes =
      plannerVisibility === "full"
        ? filtered.reduce(
            (sum, item) => sum + (item.horizonBreakdown[index]?.estimatedScheduledMinutes ?? 0),
            0
          )
        : null;
    const unscheduledGoalCount =
      plannerVisibility === "full"
        ? activeItems.filter((item) => (item.unscheduledNeededCount ?? 0) > 0).length
        : null;

    return {
      days: horizon.days,
      label: horizon.label,
      startDate: asOfDate,
      endDate: horizon.endDate,
      endingGoalCount: endingItems.length,
      activeGoalCount: activeItems.length,
      scheduledSessionCount,
      estimatedScheduledMinutes,
      atRiskGoalCount: activeItems.filter((item) => item.riskStatus === "at_risk" || item.riskStatus === "unplaceable").length,
      behindGoalCount: activeItems.filter((item) => item.riskStatus === "behind").length,
      unscheduledGoalCount,
    };
  });

  return {
    asOfDate,
    timezone,
    weekStartsOn: normalizedWeekStartsOn,
    subjectUserId,
    plannerVisibility,
    horizonsDays: normalizedHorizons,
    horizons,
    goals: filtered,
  };
}

type ForecastSupabaseClient = Parameters<typeof loadPlannerPreparationSnapshot>[0]["supabase"];

function validUnplaceableSet({
  goals,
  persistedItems,
  records,
  policyFingerprint,
  policyRevision,
  asOfDate,
}: {
  goals: Goal[];
  persistedItems: PlannerItemRow[];
  records: PlannerGoalUnplaceableRecord[];
  policyFingerprint: string;
  policyRevision: number;
  asOfDate: string;
}) {
  const prepEnd = buildPreparationWindows(asOfDate).at(-1)?.end ?? asOfDate;
  const goalById = new Map(goals.map((goal) => [goal.id, goal]));
  const lockEntriesByGoal = groupByGoalId(persistedItems, (item) => item.goal_id);
  const valid = new Set<string>();
  for (const record of records) {
    const goal = goalById.get(record.goalId);
    if (!goal) continue;
    const lockSignature = buildPlannerGoalLockSignature(
      (lockEntriesByGoal.get(goal.id) ?? []).map((item) => ({
        unitKey: item.unit_key,
        scheduledDate: item.scheduled_date,
        locked: item.locked,
      }))
    );
    if (
      isPlannerGoalUnplaceableRecordValid({
        record,
        goal,
        policyFingerprint,
        policyRevision,
        lockSignature,
        preparationEnd: prepEnd,
      })
    ) {
      valid.add(goal.id);
    }
  }
  return valid;
}

export async function loadGoalForecast({
  supabase,
  viewerUserId,
  subjectUserId,
  asOfDate,
  horizonsDays,
  filter,
  now = new Date(),
}: {
  supabase: ForecastSupabaseClient;
  viewerUserId: string;
  subjectUserId?: string;
  asOfDate?: string;
  horizonsDays?: readonly number[];
  filter?: GoalForecastFilter;
  now?: Date;
}): Promise<GoalForecastResult> {
  const targetUserId = subjectUserId ?? viewerUserId;
  const isSelf = targetUserId === viewerUserId;

  if (isSelf) {
    const [{ snapshot, persistedItems, unplaceableGoals }, dismissalsRes] = await Promise.all([
      loadPlannerPreparationSnapshot({
        supabase,
        ownerId: viewerUserId,
      }),
      supabase.from("planner_recovery_dismissals").select("goal_id,missed_on").eq("owner_id", viewerUserId),
    ]);
    if (dismissalsRes.error) {
      throw new ApiRouteError(500, "forecast_load_failed", "Goal forecast could not be loaded.");
    }
    const dismissals: RecoveryDismissal[] = (dismissalsRes.data ?? []).map((row) => ({
      goalId: row.goal_id,
      missedOn: row.missed_on,
    }));
    const timezone = snapshot.preferences?.timezone ?? "UTC";
    const resolvedAsOfDate = asOfDate ?? getDateInTimezone(now, timezone);
    const effectivePolicy = plannerPolicySchema.parse(
      snapshot.preferences?.default_policy ?? createDefaultPlannerPolicy(timezone, now.toISOString())
    );
    const unplaceableSet = validUnplaceableSet({
      goals: snapshot.goals,
      persistedItems,
      records: unplaceableGoals,
      policyFingerprint: computePlannerUnplaceablePolicyFingerprint(effectivePolicy),
      policyRevision: snapshot.preferences?.policy_revision ?? 0,
      asOfDate: resolvedAsOfDate,
    });

    return buildGoalForecast({
      goals: snapshot.goals,
      completions: snapshot.completions,
      persistedItems,
      dismissals,
      unplaceableGoalIds: unplaceableSet,
      restWeekdays: effectivePolicy.restWeekdays,
      blackoutRanges: effectivePolicy.blackoutRanges,
      asOfDate: resolvedAsOfDate,
      timezone,
      weekStartsOn: normalizeWeekStartsOn(effectivePolicy.weekStartsOn),
      subjectUserId: viewerUserId,
      plannerVisibility: "full",
      horizonsDays,
      filter,
    });
  }

  if (!isFeatureEnabled("socialEnabled")) {
    throw new ApiRouteError(403, "not_team_partner", "Partner forecasts are available only for your active team partner.");
  }
  await requireTeamPartner({ supabase, subjectUserId: targetUserId });

  const [viewerProfileRes, partnerProfileRes, goalsRes, completionsRes] = await Promise.all([
    supabase.from("profiles").select("timezone").eq("id", viewerUserId).maybeSingle(),
    supabase.rpc("get_partner_profile_service", { p_owner_id: targetUserId }),
    supabase.from("goals").select("*").eq("owner_id", targetUserId).eq("is_deleted", false).order("id"),
    supabase.from("completions").select("*").eq("user_id", targetUserId).order("id"),
  ]);

  if (partnerProfileRes.error || !partnerProfileRes.data || typeof partnerProfileRes.data !== "object") {
    throw new ApiRouteError(403, "not_team_partner", "Partner forecasts are available only for your active team partner.");
  }
  if (goalsRes.error || completionsRes.error) {
    throw new ApiRouteError(500, "forecast_load_failed", "Partner goal forecast could not be loaded.");
  }

  const timezone = viewerProfileRes.data?.timezone?.trim() || "UTC";
  const resolvedAsOfDate = asOfDate ?? getDateInTimezone(now, timezone);
  const partnerWeekStartsOn = (partnerProfileRes.data as { week_starts_on?: unknown }).week_starts_on;

  return buildGoalForecast({
    goals: (goalsRes.data ?? []) as Goal[],
    completions: (completionsRes.data ?? []) as Completion[],
    asOfDate: resolvedAsOfDate,
    timezone,
    weekStartsOn: normalizeWeekStartsOn(typeof partnerWeekStartsOn === "number" ? partnerWeekStartsOn : undefined),
    subjectUserId: targetUserId,
    plannerVisibility: "none",
    horizonsDays,
    filter,
  });
}
