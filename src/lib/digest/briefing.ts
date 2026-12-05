import type { DigestFactItem, DigestFacts } from "@/lib/digest/contract";
import { buildDigestFacts, type DigestSourceGoal, type DigestSourceItem } from "@/lib/digest/facts";
import { loadDigestProfile, withConsistentContextRevision, type DigestClient } from "@/lib/digest/load";
import { resolveBriefingPeriod, type DigestKind, type DigestPeriod } from "@/lib/digest/period";
import { getDateInTimezone } from "@/lib/dates/timezone";
import { ApiRouteError } from "@/lib/api/route";
import type { Goal } from "@/lib/goals/types";
import { findRecoverable } from "@/lib/planner/recovery/model";
import { loadRecoveryContext } from "@/lib/planner/recovery/snapshot";
import { mapPlannerCalendarTaskRows, type PlannerCalendarTask } from "@/lib/tasks/calendar-tasks";

const BRIEFING_DETAIL_LIMIT = 200;

export interface BriefingUnscheduledGoal {
  goalId: string;
  title: string;
  endDate: string | null;
  category: string;
}

export interface BriefingSnapshot {
  revision: number;
  timezone: string;
  localDate: string;
  weekStartsOn: number;
  kind: DigestKind;
  period: DigestPeriod;
  facts: DigestFacts;
  details: {
    recapItems: DigestFactItem[];
    aheadItems: DigestFactItem[];
    recoverItems: DigestFactItem[];
    unscheduledGoals: BriefingUnscheduledGoal[];
    truncated: boolean;
  };
  tasks: {
    ahead: PlannerCalendarTask[];
    overdueOpen: PlannerCalendarTask[];
  };
}

function windowItems(items: DigestSourceItem[], start: string, end: string): DigestFactItem[] {
  return items
    .filter((item) => item.scheduledDate >= start && item.scheduledDate <= end)
    .sort((left, right) =>
      left.scheduledDate.localeCompare(right.scheduledDate) ||
      left.title.localeCompare(right.title) ||
      left.goalId.localeCompare(right.goalId)
    )
    .map((item) => ({
      goalId: item.goalId,
      title: item.title,
      date: item.scheduledDate,
      state: item.credited ? "completed" : "open",
      ...(item.requirementKind ? { requirementKind: item.requirementKind } : {}),
    }));
}

function liveGoalsInWindow(goals: Goal[], period: DigestPeriod): Array<DigestSourceGoal & { endDate: string | null; category: string }> {
  return goals
    .filter(
      (goal) =>
        goal.archived_at === null &&
        goal.start_date <= period.aheadEnd &&
        (goal.end_date === null || goal.end_date >= period.aheadStart)
    )
    .map((goal) => ({
      goalId: goal.id,
      title: goal.title,
      endDate: goal.end_date,
      category: goal.category,
    }));
}

async function loadBriefingTasks({
  supabase,
  userId,
  aheadStart,
  aheadEnd,
  localDate,
}: {
  supabase: DigestClient;
  userId: string;
  aheadStart: string;
  aheadEnd: string;
  localDate: string;
}) {
  const { data, error } = await supabase
    .from("planner_tasks")
    .select("id,title,scheduled_date,scheduled_time,completed_at,updated_at,created_at")
    .eq("owner_id", userId)
    .eq("is_deleted", false)
    .or(`and(scheduled_date.gte.${aheadStart},scheduled_date.lte.${aheadEnd}),and(scheduled_date.lt.${localDate},completed_at.is.null)`)
    .order("scheduled_date", { ascending: true })
    .order("id", { ascending: true })
    .limit(BRIEFING_DETAIL_LIMIT * 2);
  if (error) {
    throw new ApiRouteError(500, "briefing_tasks_load_failed", "Briefing tasks could not be loaded.", undefined, error);
  }
  const tasks = mapPlannerCalendarTaskRows(data ?? []);
  const aheadAll = tasks.filter((task) => task.scheduledDate >= aheadStart && task.scheduledDate <= aheadEnd);
  const overdueAll = tasks.filter((task) => task.scheduledDate < localDate && task.completedAt === null);
  return {
    ahead: aheadAll.slice(0, BRIEFING_DETAIL_LIMIT),
    overdueOpen: overdueAll.slice(0, BRIEFING_DETAIL_LIMIT),
    truncated: aheadAll.length > BRIEFING_DETAIL_LIMIT || overdueAll.length > BRIEFING_DETAIL_LIMIT,
  };
}

/**
 * Pure, side-effect-free briefing snapshot for personal AI assistants.
 * Reads deterministic recap, ahead, recovery, unscheduled goals, and tasks
 * without creating check-in offers or invoking Goalmaxxing AI.
 */
export async function loadBriefingSnapshot({
  supabase,
  userId,
  kind,
  asOfDate,
  recapStart,
  recapEnd,
  aheadStart,
  aheadEnd,
  now = new Date(),
}: {
  supabase: DigestClient;
  userId: string;
  kind?: DigestKind;
  asOfDate?: string;
  recapStart?: string;
  recapEnd?: string;
  aheadStart?: string;
  aheadEnd?: string;
  now?: Date;
}): Promise<BriefingSnapshot> {
  return withConsistentContextRevision({
    supabase,
    userId,
    conflictMessage: "Your data changed while reading the briefing. Please refresh.",
    load: async () => {
      const profile = await loadDigestProfile(supabase, userId);
      const localDate = asOfDate ?? getDateInTimezone(now, profile.timezone);
      const period = resolveBriefingPeriod({
        localDate,
        weekStartsOn: profile.weekStartsOn,
        kind,
        recapStart,
        recapEnd,
        aheadStart,
        aheadEnd,
      });

      const [{ goals, sessions, recovery }, taskResult] = await Promise.all([
        loadRecoveryContext({ supabase, userId, now, asOfDate: localDate }),
        loadBriefingTasks({
          supabase,
          userId,
          aheadStart: period.aheadStart,
          aheadEnd: period.aheadEnd,
          localDate,
        }),
      ]);

      const titleByGoalId = new Map(goals.map((goal) => [goal.id, goal.title]));
      const items: DigestSourceItem[] = sessions.flatMap((session) => {
        const title = titleByGoalId.get(session.goalId);
        const inRecap = session.date >= period.recapStart && session.date <= period.recapEnd;
        const inAhead = session.date >= period.aheadStart && session.date <= period.aheadEnd;
        return title && (inRecap || inAhead)
          ? [{
              goalId: session.goalId,
              title,
              scheduledDate: session.date,
              credited: session.credited,
              requirementKind: session.requirementKind,
            }]
          : [];
      });

      const recoverItems: DigestFactItem[] = findRecoverable(recovery).map(({ session, goal }) => ({
        goalId: goal.id,
        title: goal.title,
        date: session.date,
        state: "open",
        requirementKind: goal.kind,
      }));

      const liveGoals = liveGoalsInWindow(goals, period);
      const facts = buildDigestFacts({
        period,
        items,
        recoverable: recoverItems,
        goals: liveGoals,
      });

      const recapItems = windowItems(items, period.recapStart, period.recapEnd);
      const aheadItems = windowItems(items, period.aheadStart, period.aheadEnd);
      const placedAheadIds = new Set(aheadItems.map((item) => item.goalId));
      const unscheduledGoals: BriefingUnscheduledGoal[] = liveGoals
        .filter((goal) => !placedAheadIds.has(goal.goalId))
        .map(({ goalId, title, endDate, category }) => ({ goalId, title, endDate, category }));

      const truncated =
        recapItems.length > BRIEFING_DETAIL_LIMIT ||
        aheadItems.length > BRIEFING_DETAIL_LIMIT ||
        recoverItems.length > BRIEFING_DETAIL_LIMIT ||
        unscheduledGoals.length > BRIEFING_DETAIL_LIMIT ||
        taskResult.truncated;

      return {
        timezone: profile.timezone,
        localDate,
        weekStartsOn: profile.weekStartsOn,
        kind: period.kind,
        period,
        facts,
        details: {
          recapItems: recapItems.slice(0, BRIEFING_DETAIL_LIMIT),
          aheadItems: aheadItems.slice(0, BRIEFING_DETAIL_LIMIT),
          recoverItems: recoverItems.slice(0, BRIEFING_DETAIL_LIMIT),
          unscheduledGoals: unscheduledGoals.slice(0, BRIEFING_DETAIL_LIMIT),
          truncated,
        },
        tasks: {
          ahead: taskResult.ahead,
          overdueOpen: taskResult.overdueOpen,
        },
      };
    },
  });
}
