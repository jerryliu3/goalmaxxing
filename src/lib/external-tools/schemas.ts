import { goalNameSchema } from "@cadence/shared/goals/name";
import { coachMemoryInputSchema, coachPageSchema } from "@cadence/shared/coach";
import { z } from "zod";
import { plannerGoalSchema } from "@/lib/planner/contracts/kernel-schema";
import { contextQuerySchema, previewRequestSchema, publishSchema } from "@/lib/planner/contracts/requests";
import { plannerPolicySchema } from "@/lib/planner/policy";
import { plannerLocalTimeSchema } from "@/lib/planner/schedule-time";
import { targetedExactDateRequestSchema } from "@/lib/planner/exact-date-dispatch";
import { calendarTasksQuerySchema, plannerTaskCompletionRequestSchema, plannerTaskScheduleRequestSchema } from "@/lib/tasks/calendar-tasks";
import { validateGoalDefinition } from "@/lib/goals/definition-validation";
import { MAX_FORECAST_HORIZON_DAYS, MAX_FORECAST_HORIZONS } from "@/lib/goals/forecast";
import { MAX_GOAL_TARGET_COUNT, MAX_HORIZON_MONTHS, MAX_PLANNER_WINDOW_DAYS } from "@/lib/planner/contracts/bounds";
import { countDateWindowDays } from "@/lib/planner/dates";
import { isValidIanaTimezone } from "@/lib/dates/timezone";
import { recoveryDismissRequestSchema } from "@/lib/planner/recovery/contract";

export const externalGoalRowSchema = plannerGoalSchema.extend({
  category_key: z.string(), reward_text: z.string().nullable(),
  difficulty: z.enum(["easy", "medium", "hard"]), is_private: z.boolean(),
  plaque_target: z.number().int().positive().nullable(),
  featured_on_profile: z.boolean(),
});
export const goalDefinitionSchema = z.object({
  title: goalNameSchema,
  description: z.string().max(10_000).nullable().default(null),
  rewardText: z.string().max(1_000).nullable().default(null),
  category: z.string().trim().min(1).max(100).default("Personal"),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).nullable().default(null),
  frequencyType: z.enum(["recurring", "fixed_milestones"]),
  recurrenceInterval: z.enum(["daily", "weekly", "monthly"]).nullable().default(null),
  targetCount: z.number().int().positive().max(MAX_GOAL_TARGET_COUNT).nullable().default(null),
  targetBasis: z.enum(["period", "lifetime"]).default("period"),
  milestoneNames: z.array(z.string().trim().max(1_000)).max(MAX_GOAL_TARGET_COUNT).nullable().default(null),
  startDate: z.iso.date(), endDate: z.iso.date().nullable().default(null),
  defaultLocalTime: plannerLocalTimeSchema.nullable().default(null),
  teamId: z.uuid().nullable().default(null), isPrivate: z.boolean().default(true),
  difficulty: z.enum(["easy", "medium", "hard"]).default("medium"),
  plaqueTarget: z.number().int().positive().max(MAX_GOAL_TARGET_COUNT).nullable().default(null),
}).strict().superRefine((goal, ctx) => {
  if (goal.frequencyType === "recurring" && !goal.recurrenceInterval) ctx.addIssue({ code: "custom", message: "Recurring goals require recurrenceInterval.", path: ["recurrenceInterval"] });
  if (goal.frequencyType === "fixed_milestones" && (!goal.targetCount || goal.recurrenceInterval !== null)) ctx.addIssue({ code: "custom", message: "Milestone goals require targetCount and no recurrenceInterval.", path: ["targetCount"] });
  if (goal.milestoneNames && (goal.frequencyType !== "fixed_milestones" || goal.milestoneNames.length !== goal.targetCount)) ctx.addIssue({ code: "custom", message: "milestoneNames must match the milestone targetCount.", path: ["milestoneNames"] });
  if (goal.frequencyType === "recurring" && goal.targetBasis === "lifetime" && !goal.targetCount) ctx.addIssue({ code: "custom", message: "Lifetime goals require targetCount.", path: ["targetCount"] });
  for (const issue of validateGoalDefinition({ frequencyType: goal.frequencyType, recurrenceInterval: goal.recurrenceInterval, targetCount: goal.targetCount, targetBasis: goal.targetBasis, startDate: goal.startDate, endDate: goal.endDate })) {
    if (issue.code !== "target_exceeds_capacity") ctx.addIssue({ code: "custom", message: issue.message });
  }
});
const requestId = z.uuid().describe("Stable UUID for this logical mutation. Reuse unchanged when retrying; use a new UUID for a different edit.");
const goalId = z.uuid();
const expectedUpdatedAt = z.iso.datetime({ offset: true }).describe("Exact updated_at from get_goal; prevents overwriting a newer edit.");
const scopeMonthSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).describe("Calendar month in YYYY-MM format.");
const ianaTimezoneSchema = z.string().trim().min(1).max(100).refine(isValidIanaTimezone, "Invalid IANA timezone.");

export const operationSchemas = {
  get_account: z.object({}).strict(),
  list_goals: z.object({
    limit: z.number().int().min(1).max(100).default(50),
    after: z.uuid().optional(),
    includeArchived: z.boolean().default(false),
    endDateBefore: z.iso.date().optional(),
    endDateAfter: z.iso.date().optional(),
    frequencyType: z.enum(["recurring", "fixed_milestones"]).optional(),
    category: z.string().trim().min(1).max(100).optional(),
    teamOnly: z.boolean().default(false),
    subjectUserId: z.uuid().optional().describe("Optional active Duo partner user ID to list partner-visible goals."),
  }).strict(),
  get_goal: z.object({ goalId }).strict(),
  create_goal: z.object({ requestId, goal: goalDefinitionSchema }).strict(),
  update_goal: z.object({ requestId, goalId, expectedUpdatedAt, goal: goalDefinitionSchema }).strict(),
  set_goal_archived: z.object({ requestId, goalId, expectedUpdatedAt, archived: z.boolean() }).strict(),
  set_goal_link: z.object({ requestId, goalId, expectedUpdatedAt, targetGoalId: z.uuid().nullable() }).strict(),
  get_progress: z.object({
    viewDate: z.iso.date().optional(),
    factsFrom: z.iso.date().optional(),
    factsTo: z.iso.date().optional(),
    subjectUserId: z.uuid().optional().describe("Optional active Duo partner user ID for partner progress."),
  }).strict().refine(v => Boolean(v.factsFrom) === Boolean(v.factsTo), "Supply both fact-window dates.").refine(v => !(v.viewDate && v.factsFrom), "Choose a view date or a fact window."),
  get_goal_forecast: z.object({
    horizonsDays: z.array(z.number().int().min(1).max(MAX_FORECAST_HORIZON_DAYS)).min(1).max(MAX_FORECAST_HORIZONS).optional()
      .describe("Horizon buckets in days from asOfDate. Defaults to [1, 7, 30, 90]."),
    asOfDate: z.iso.date().optional(),
    endingWithinDays: z.number().int().min(1).max(MAX_FORECAST_HORIZON_DAYS).optional(),
    endDateBefore: z.iso.date().optional(),
    endDateAfter: z.iso.date().optional(),
    category: z.string().trim().min(1).max(100).optional(),
    lifecycle: z.enum(["upcoming", "active", "ended", "archived"]).optional(),
    includeArchived: z.boolean().default(false),
    includeUnscheduledOnly: z.boolean().default(false),
    subjectUserId: z.uuid().optional().describe("Optional active Duo partner user ID for deadline-based partner forecast (without private planner schedules)."),
  }).strict(),
  get_briefing: z.object({
    kind: z.enum(["daily", "weekly", "monthly"]).optional().describe("Cadence window to read. Omit to auto-resolve widest cadence for the date."),
    asOfDate: z.iso.date().optional(),
    recapStart: z.iso.date().optional(),
    recapEnd: z.iso.date().optional(),
    aheadStart: z.iso.date().optional(),
    aheadEnd: z.iso.date().optional(),
  }).strict()
    .refine(v => Boolean(v.recapStart) === Boolean(v.recapEnd), "Supply both recapStart and recapEnd.")
    .refine(v => Boolean(v.aheadStart) === Boolean(v.aheadEnd), "Supply both aheadStart and aheadEnd.")
    .refine(v => !v.recapStart || !v.recapEnd || (v.recapStart <= v.recapEnd && countDateWindowDays({ start: v.recapStart, end: v.recapEnd }) <= MAX_PLANNER_WINDOW_DAYS), "Recap window must be ordered and within 366 days.")
    .refine(v => !v.aheadStart || !v.aheadEnd || (v.aheadStart <= v.aheadEnd && countDateWindowDays({ start: v.aheadStart, end: v.aheadEnd }) <= MAX_PLANNER_WINDOW_DAYS), "Ahead window must be ordered and within 366 days."),
  get_plan: contextQuerySchema.strict(),
  preview_plan: previewRequestSchema.safeExtend({ policy: plannerPolicySchema.optional() }).strict(),
  publish_plan: publishSchema.safeExtend({ policy: plannerPolicySchema.optional() }).strict(),
  prepare_plan: z.object({
    scopeMonth: scopeMonthSchema,
    visibleStart: z.iso.date(),
    visibleEnd: z.iso.date(),
    rebalanceExistingAssignments: z.boolean().default(false),
  }).strict().refine(v => v.visibleEnd >= v.visibleStart && countDateWindowDays({ start: v.visibleStart, end: v.visibleEnd }) <= MAX_PLANNER_WINDOW_DAYS, `Visible window must be ordered and within ${MAX_PLANNER_WINDOW_DAYS} days (horizon up to ${MAX_HORIZON_MONTHS} months).`),
  get_recovery_plan: z.object({
    rebalance: z.boolean().default(false).describe("When true, proposes spreading recoverable misses evenly with future unlocked sessions; default false moves only missed sessions."),
  }).strict(),
  dismiss_recovery: recoveryDismissRequestSchema,
  update_preferences: z.object({
    timezone: ianaTimezoneSchema,
    defaultPolicy: plannerPolicySchema.optional(),
  }).strict(),
  set_completion: targetedExactDateRequestSchema,
  list_tasks: calendarTasksQuerySchema.strict(),
  create_task: z.object({ requestId, title: z.string().trim().min(1).max(200), scheduledDate: z.iso.date(), scheduledTime: plannerLocalTimeSchema.nullable().default(null) }).strict(),
  set_task_schedule: plannerTaskScheduleRequestSchema.extend({ taskId: z.uuid() }).strict(),
  set_task_completion: plannerTaskCompletionRequestSchema.extend({ taskId: z.uuid() }).strict(),
  get_insights: z.object({
    subjectUserId: z.uuid().optional().describe("Optional active Duo partner user ID for partner completion stats."),
  }).strict(),
  get_team: z.object({}).strict(),
  get_social_feed: z.object({
    scope: z.enum(["team", "cohort", "global"]).default("team"),
    scopeId: z.uuid().optional(),
    cursor: z.string().trim().min(1).max(500).optional(),
    limit: z.number().int().min(1).max(50).default(30),
  }).strict(),
  get_coach_context: coachPageSchema.partial({ surface: true }).transform(page => ({ ...page, surface: page.surface ?? "plan" })),
  list_coach_topics: z.object({
    includeArchived: z.boolean().default(false),
  }).strict(),
  list_coach_memories: z.object({
    topicId: z.uuid().optional(),
    globalOnly: z.boolean().default(false),
    kind: z.enum(["preference", "observation"]).optional(),
    limit: z.number().int().min(1).max(200).default(100),
  }).strict().refine(v => !(v.globalOnly && v.topicId), "Choose either topicId or globalOnly."),
  create_coach_memory: coachMemoryInputSchema.omit({ sourceMessageId: true }).extend({
    topicId: z.uuid().nullable().default(null),
  }).strict(),
  update_coach_memory: z.object({
    memoryId: z.uuid(),
    version: z.number().int().nonnegative(),
    content: z.string().trim().min(1).max(1000),
  }).strict(),
  delete_coach_memory: z.object({
    memoryId: z.uuid(),
    version: z.number().int().nonnegative(),
  }).strict(),
  list_coach_actions: z.object({
    limit: z.number().int().min(1).max(50).default(20),
    status: z.enum(["proposed", "applied", "rejected", "superseded", "undone"]).optional(),
    beforeCreatedAt: z.iso.datetime({ offset: true }).optional(),
    beforeId: z.uuid().optional(),
  }).strict().refine(v => Boolean(v.beforeCreatedAt) === Boolean(v.beforeId), "Supply both beforeCreatedAt and beforeId for cursor pagination."),
} as const;
export type OperationName = keyof typeof operationSchemas;
export type GoalDefinition = z.infer<typeof goalDefinitionSchema>;
