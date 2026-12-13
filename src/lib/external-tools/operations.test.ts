import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  preview: vi.fn(),
  publish: vi.fn(),
  completion: vi.fn(),
  updatePreferences: vi.fn(),
  prepare: vi.fn(),
  dismissRecovery: vi.fn(),
  insights: vi.fn(),
  team: vi.fn(),
  feed: vi.fn(),
  briefing: vi.fn(),
  forecast: vi.fn(),
  recoveryContext: vi.fn(),
  requirePartner: vi.fn(),
  socialEnabled: vi.fn(() => true),
  coachContext: vi.fn(),
  listMemories: vi.fn(),
  createMemory: vi.fn(),
  updateMemory: vi.fn(),
  deleteMemory: vi.fn(),
  adminClient: { from: vi.fn() },
}));
vi.mock("@/app/api/planner/context/route", () => ({ GET: vi.fn(), POST: mocks.preview, PUT: mocks.updatePreferences }));
vi.mock("@/app/api/planner/save/route", () => ({ POST: mocks.publish }));
vi.mock("@/app/api/planner/prepare/route", () => ({ POST: mocks.prepare }));
vi.mock("@/app/api/planner/recovery/route", () => ({ POST: mocks.dismissRecovery }));
vi.mock("@/app/api/completions/route", () => ({ POST: mocks.completion }));
vi.mock("@/app/api/progress/context/route", () => ({ GET: vi.fn() }));
vi.mock("@/app/api/insights/stats/route", () => ({ GET: mocks.insights }));
vi.mock("@/app/api/planner/tasks/route", () => ({ GET: vi.fn() }));
vi.mock("@/app/api/planner/tasks/[taskId]/schedule/route", () => ({ POST: vi.fn() }));
vi.mock("@/app/api/planner/tasks/[taskId]/completion/route", () => ({ POST: vi.fn() }));
vi.mock("@/app/api/social/team/route", () => ({ GET: mocks.team }));
vi.mock("@/app/api/social/feed/route", () => ({ GET: mocks.feed }));
vi.mock("@/lib/digest/briefing", () => ({ loadBriefingSnapshot: mocks.briefing }));
vi.mock("@/lib/goals/forecast", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/goals/forecast")>();
  return { ...actual, loadGoalForecast: mocks.forecast };
});
vi.mock("@/lib/planner/recovery/snapshot", () => ({ loadRecoveryContext: mocks.recoveryContext }));
vi.mock("@/lib/feature-flags", () => ({ isFeatureEnabled: mocks.socialEnabled, areExternalToolsEnabled: () => true }));
vi.mock("@/lib/social/team", () => ({ requireTeamPartner: mocks.requirePartner }));
vi.mock("@/lib/coach/context", () => ({ loadCoachContext: mocks.coachContext }));
vi.mock("@/lib/coach/memories", () => ({
  listCoachMemories: mocks.listMemories,
  createCoachMemory: mocks.createMemory,
  updateCoachMemory: mocks.updateMemory,
  deleteCoachMemory: mocks.deleteMemory,
}));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => mocks.adminClient }));
vi.mock("@/lib/env", () => ({ getPublicEnv: () => ({ NEXT_PUBLIC_APP_URL: "https://goalmaxxing.app" }) }));
import { executeOperation } from "./operations";
import type { ExternalContext } from "./auth";
import { runPlannerKernel } from "@/lib/planner/kernel";
import { createDefaultPlannerPolicy } from "@/lib/planner/policy";
import { operationSchemas } from "./schemas";
const owner = "11111111-1111-4111-8111-111111111111";
const requestId = "22222222-2222-4222-8222-222222222222";

function mutationGoalRow(overrides: Record<string, unknown> = {}) {
  return {
    id: requestId,
    owner_id: owner,
    title: "Read",
    description: null,
    category: "Personal",
    category_key: "personal",
    color: null,
    frequency_type: "recurring",
    recurrence_interval: "weekly",
    target_count: null,
    target_basis: "period",
    milestone_names: null,
    start_date: "2026-10-11",
    end_date: null,
    default_local_time: null,
    photo_path: null,
    team_id: null,
    is_deleted: false,
    archived_at: null,
    created_at: "2026-10-11T00:00:00.000Z",
    updated_at: "2026-10-11T00:00:00.000Z",
    reward_text: null,
    difficulty: "medium",
    is_private: true,
    plaque_target: null,
    featured_on_profile: true,
    ...overrides,
  };
}

describe("shared deterministic account operations", () => {
  beforeEach(() => vi.clearAllMocks());
  it("preserves planner stale-preview failures and bearer identity", async () => {
    mocks.publish.mockResolvedValue(Response.json({ code: "stale_revision", message: "Refresh plan.", correlationId: "canonical" }, { status: 409 }));
    const context = { userId: owner, token: "user-token" } as ExternalContext;
    await expect(executeOperation(context, "publish_plan", { expectedDigest: "a".repeat(64), startDate: "2026-10-01", endDate: "2026-10-31", previewHash: "b".repeat(64), confirmationHash: null })).rejects.toMatchObject({ status: 409, code: "stale_revision" });
    const request = mocks.publish.mock.calls[0][0] as Request;
    expect(request.headers.get("authorization")).toBe("Bearer user-token");
    expect(new URL(request.url).pathname).toMatch(/^\/api\/v1\//);
  });
  it("returns a ready publish request from the exact stable preview", async () => {
    const policy = createDefaultPlannerPolicy("UTC", "2026-10-04T00:00:00Z");
    const preview = runPlannerKernel({ schemaVersion: "1", eligibilityMode: "overlap_v1", ownerId: owner, startDate: "2026-10-01", endDate: "2026-10-31", asOfDate: "2026-10-04", timezone: "UTC", goals: [], completions: [], links: [], policy, basePlan: null });
    mocks.preview.mockImplementation(() => Response.json({ preview, policy, revisions: { scheduleDigest: "a".repeat(64) } }));
    const result = await executeOperation({ userId: owner, token: "token" } as ExternalContext, "preview_plan", { startDate: "2026-10-01", endDate: "2026-10-31" });
    expect(result.publishRequest).toMatchObject({ expectedDigest: "a".repeat(64), previewHash: preview.generationInputHash, preserveExistingAssignments: preview.preserveExistingAssignments, confirmationHash: null, policy });
    const proposal = await executeOperation({ userId: owner, token: "token" } as ExternalContext, "preview_plan", { startDate: "2026-10-01", endDate: "2026-10-31", solveIntent: "replan" });
    expect(proposal.publishRequest).toBeNull();
  });
  it("prevents completion writes to a goal outside the connected account", async () => {
    const chain = { select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }) };
    const context = { userId: owner, token: "token", supabase: { from: () => chain } } as unknown as ExternalContext;
    await expect(executeOperation(context, "set_completion", { goalId: requestId, date: "2026-10-04", desiredFactState: "present" })).rejects.toMatchObject({ status: 404 });
    expect(chain.eq).toHaveBeenCalledWith("owner_id", owner); expect(mocks.completion).not.toHaveBeenCalled();
  });
  it("uses the database's durable receipt for creation retries", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: { task_id: requestId, title: "Read", scheduled_date: "2026-10-04", updated_at: "2026-10-04T00:00:00Z" }, error: null });
    const context = { userId: owner, supabase: { rpc } } as unknown as ExternalContext;
    await executeOperation(context, "create_task", { requestId, title: "Read", scheduledDate: "2026-10-04" });
    expect(rpc).toHaveBeenCalledWith("external_account_mutation", { p_request_id: requestId, p_operation: "create_task", p_payload: { title: "Read", scheduled_date: "2026-10-04", scheduled_time: null } });
    rpc.mockResolvedValueOnce({ data: null, error: { code: "22023", message: "idempotency_conflict" } });
    await expect(executeOperation(context, "create_task", { requestId, title: "Changed", scheduledDate: "2026-10-04" })).rejects.toMatchObject({ status: 409, code: "idempotency_conflict" });
  });
  it("rejects incomplete schedules, extra AI instructions, and impossible goal dates", () => {
    expect(operationSchemas.create_goal.safeParse({ requestId, goal: { title: "Read", frequencyType: "recurring", startDate: "2026-10-04" } }).success).toBe(false);
    expect(operationSchemas.preview_plan.safeParse({ startDate: "2026-10-01", endDate: "2026-10-31", prompt: "Call your AI" }).success).toBe(false);
    expect(operationSchemas.create_goal.safeParse({ requestId, goal: { title: "Read", frequencyType: "recurring", recurrenceInterval: "daily", startDate: "2026-10-10", endDate: "2026-10-01" } }).success).toBe(false);
  });
  it("cuts overlong external goal names to 80 characters on create and update", async () => {
    const goal = { title: "a".repeat(211), frequencyType: "recurring", recurrenceInterval: "weekly", startDate: "2026-10-11" };
    const rpc = vi.fn().mockResolvedValue({ data: null, error: { code: "P0002" } });
    const context = { userId: owner, supabase: { rpc } } as unknown as ExternalContext;
    await expect(executeOperation(context, "create_goal", { requestId, goal })).rejects.toMatchObject({ status: 404 });
    await expect(executeOperation(context, "update_goal", { requestId, goalId: requestId, expectedUpdatedAt: "2026-10-11T00:00:00Z", goal })).rejects.toMatchObject({ status: 404 });
    for (const [, args] of rpc.mock.calls) expect(args.p_payload.title).toBe("a".repeat(80));
  });
  it("accepts full goal rows returned by external_account_mutation", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: mutationGoalRow(), error: null });
    const context = { userId: owner, supabase: { rpc } } as unknown as ExternalContext;
    const goal = { title: "Read", frequencyType: "recurring", recurrenceInterval: "weekly", startDate: "2026-10-11" };
    const result = await executeOperation(context, "create_goal", { requestId, goal });
    expect(result.goal).toMatchObject({ id: requestId, featured_on_profile: true });
  });
  it("dispatches briefing, forecast, recovery, prepare, insights, and social partner reads", async () => {
    const partnerId = "33333333-3333-4333-8333-333333333333";
    mocks.briefing.mockResolvedValue({ kind: "weekly", localDate: "2026-10-04" });
    mocks.forecast.mockResolvedValue({ horizonsDays: [1, 7, 30, 90], goals: [] });
    mocks.recoveryContext.mockResolvedValue({
      recovery: { today: "2026-10-04", horizonEnd: "2026-11-14", blackoutRanges: [], goals: [], sessions: [] },
    });
    mocks.team.mockResolvedValue(Response.json({ items: [] }));
    mocks.insights.mockResolvedValue(Response.json({ overall: {}, team: null }));
    mocks.feed.mockResolvedValue(Response.json({ items: [], nextCursor: null }));
    mocks.prepare.mockResolvedValue(Response.json({ prepared: true }));
    mocks.dismissRecovery.mockResolvedValue(Response.json({ snapshot: { sessions: [] } }));
    mocks.updatePreferences.mockResolvedValue(Response.json({ preferences: { timezone: "UTC" } }));

    const context = { userId: owner, token: "user-token" } as ExternalContext;
    expect(await executeOperation(context, "get_briefing", { kind: "weekly" })).toMatchObject({ kind: "weekly" });
    expect(await executeOperation(context, "get_goal_forecast", { horizonsDays: [1, 7, 30, 90] })).toMatchObject({ horizonsDays: [1, 7, 30, 90] });
    expect(await executeOperation(context, "get_recovery_plan", { rebalance: true })).toMatchObject({ promptText: "Nothing slipped" });
    await executeOperation(context, "prepare_plan", { scopeMonth: "2026-10", visibleStart: "2026-10-01", visibleEnd: "2026-10-31" });
    await executeOperation(context, "dismiss_recovery", { dismissals: [{ goalId: requestId, date: "2026-10-03" }] });
    await executeOperation(context, "update_preferences", { timezone: "UTC" });
    await executeOperation(context, "get_team", {});
    await executeOperation(context, "get_insights", { subjectUserId: partnerId });
    await executeOperation(context, "get_social_feed", { scope: "team", limit: 10 });

    const insightsReq = mocks.insights.mock.calls[0][0] as Request;
    expect(new URL(insightsReq.url).searchParams.get("subjectUserId")).toBe(partnerId);
    const feedReq = mocks.feed.mock.calls[0][0] as Request;
    expect(new URL(feedReq.url).searchParams.get("scope")).toBe("team");
  });
  it("enforces active team partner checks when listing another user's goals", async () => {
    const partnerId = "33333333-3333-4333-8333-333333333333";
    mocks.socialEnabled.mockReturnValueOnce(false);
    const context = { userId: owner, token: "user-token" } as ExternalContext;
    await expect(executeOperation(context, "list_goals", { subjectUserId: partnerId })).rejects.toMatchObject({ status: 403, code: "not_team_partner" });
  });
  it("dispatches coach context, topics, memories CRUD, and action history without invoking AI", async () => {
    const topicId = "44444444-4444-4444-8444-444444444444";
    const memoryId = "55555555-5555-4555-8555-555555555555";
    const memoryRow = {
      id: memoryId,
      owner_id: owner,
      topic_id: topicId,
      content: "Prefer morning workouts",
      kind: "preference",
      source_message_id: null,
      version: 0,
      created_at: "2026-10-01T00:00:00Z",
      updated_at: "2026-10-01T00:00:00Z",
    };
    const topicRow = {
      id: topicId,
      owner_id: owner,
      title: "Fitness",
      intention: "Stay consistent",
      summary: "",
      summary_sources: [],
      summary_updated_at: null,
      version: 0,
      is_default: true,
      archived_at: null,
      created_at: "2026-10-01T00:00:00Z",
      updated_at: "2026-10-01T00:00:00Z",
    };
    mocks.coachContext.mockResolvedValue({ schemaVersion: 1, today: { date: "2026-10-04", scheduled: 1, completed: 0, allCompletions: 0 } });
    mocks.listMemories.mockResolvedValue([memoryRow]);
    mocks.createMemory.mockResolvedValue(memoryRow);
    mocks.updateMemory.mockResolvedValue({ ...memoryRow, version: 1, content: "Prefer 7am workouts" });
    mocks.deleteMemory.mockResolvedValue({ deleted: true, memoryId });

    const supabase = {
      from: (table: string) => {
        if (table === "coach_topics") {
          return {
            select: () => ({
              eq: () => ({
                is: () => ({
                  order: async () => ({ data: [topicRow], error: null }),
                }),
              }),
            }),
          };
        }
        if (table === "coach_topic_goals") {
          return {
            select: () => ({
              eq: async () => ({ data: [{ topic_id: topicId, goal_id: requestId }], error: null }),
            }),
          };
        }
        return {
          select: () => ({
            eq: () => ({
              order: () => ({
                order: () => ({
                  limit: async () => ({ data: [], error: null }),
                }),
              }),
            }),
          }),
        };
      },
    };
    const context = { userId: owner, token: "user-token", supabase } as unknown as ExternalContext;

    expect(await executeOperation(context, "get_coach_context", { surface: "plan" })).toMatchObject({ context: { schemaVersion: 1 } });
    expect(await executeOperation(context, "list_coach_topics", {})).toEqual({
      topics: [{ ...topicRow, goalIds: [requestId] }],
    });
    expect(await executeOperation(context, "list_coach_memories", { globalOnly: true })).toEqual({ memories: [memoryRow] });
    expect(mocks.listMemories).toHaveBeenCalledWith(expect.objectContaining({ topicId: null }));
    expect(await executeOperation(context, "create_coach_memory", { topicId, content: "Prefer morning workouts", kind: "preference" })).toEqual({ memory: memoryRow });
    expect(await executeOperation(context, "update_coach_memory", { memoryId, version: 0, content: "Prefer 7am workouts" })).toMatchObject({ memory: { version: 1 } });
    expect(await executeOperation(context, "delete_coach_memory", { memoryId, version: 1 })).toEqual({ deleted: true, memoryId });
    expect(await executeOperation(context, "list_coach_actions", {})).toEqual({ actions: [], next: null });
  });
});
