import { beforeEach, describe, expect, it, vi } from "vitest";
import { loadBriefingSnapshot } from "./briefing";
import type { DigestClient } from "./load";

const mocks = vi.hoisted(() => ({
  loadRecoveryContext: vi.fn(),
}));

vi.mock("@/lib/planner/recovery/snapshot", () => ({
  loadRecoveryContext: mocks.loadRecoveryContext,
}));

function makeSupabase({
  revision = 4,
  timezone = "America/New_York",
  weekStartsOn = 1,
  tasks = [] as Array<Record<string, unknown>>,
} = {}) {
  const rpcCalls: string[] = [];
  const updateCalls: string[] = [];
  const client = {
    rpc: (name: string) => {
      rpcCalls.push(name);
      return Promise.resolve({ data: null, error: null });
    },
    from: (table: string) => {
      if (table === "coach_context_versions") {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: { revision }, error: null }),
            }),
          }),
        };
      }
      if (table === "profiles") {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: { timezone, week_starts_on: weekStartsOn, digest_auto_show: true },
                error: null,
              }),
            }),
          }),
        };
      }
      if (table === "planner_tasks") {
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                or: () => ({
                  order: () => ({
                    order: () => ({
                      limit: async () => ({ data: tasks, error: null }),
                    }),
                  }),
                }),
              }),
            }),
          }),
        };
      }
      updateCalls.push(table);
      throw new Error(`Unexpected table access: ${table}`);
    },
  } as unknown as DigestClient;
  return { client, rpcCalls, updateCalls };
}

describe("loadBriefingSnapshot", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.loadRecoveryContext.mockResolvedValue({
      today: "2026-09-09",
      goals: [
        {
          id: "goal-run",
          title: "Run 3x",
          category: "Health",
          start_date: "2026-09-01",
          end_date: "2026-09-30",
          archived_at: null,
        },
        {
          id: "goal-read",
          title: "Read book",
          category: "Learning",
          start_date: "2026-09-01",
          end_date: null,
          archived_at: null,
        },
      ],
      sessions: [
        { goalId: "goal-run", unitKey: "u1", date: "2026-09-07", locked: false, credited: true, creditWindowEnd: "2026-09-13", requirementKind: "cadence", label: "Session 1 of 3" },
        { goalId: "goal-run", unitKey: "u2", date: "2026-09-09", locked: false, credited: false, creditWindowEnd: "2026-09-13", requirementKind: "cadence", label: "Session 2 of 3" },
        { goalId: "goal-run", unitKey: "u3", date: "2026-09-11", locked: false, credited: false, creditWindowEnd: "2026-09-13", requirementKind: "cadence", label: "Session 3 of 3" },
      ],
      recovery: {
        today: "2026-09-09",
        horizonEnd: "2026-10-20",
        blackoutRanges: [],
        goals: [
          { id: "goal-run", title: "Run 3x", kind: "cadence", interval: "weekly", endDate: "2026-09-30", restDays: [], completedDates: [] },
        ],
        sessions: [
          { id: "goal-run:2026-09-08", goalId: "goal-run", unitKey: "u0", date: "2026-09-08", label: "Session 1", status: "missed", locked: false, windowEnd: "2026-09-13" },
        ],
      },
    });
  });

  it("loads weekly briefing facts and tasks without touching user_digests or AI", async () => {
    const { client, rpcCalls, updateCalls } = makeSupabase({
      tasks: [
        { id: "11111111-1111-4111-8111-111111111111", title: "Buy shoes", scheduled_date: "2026-09-10", scheduled_time: "14:00", completed_at: null, updated_at: "2026-09-09T10:00:00Z" },
        { id: "22222222-2222-4222-8222-222222222222", title: "Overdue item", scheduled_date: "2026-09-05", scheduled_time: null, completed_at: null, updated_at: "2026-09-05T10:00:00Z" },
      ],
    });

    const snapshot = await loadBriefingSnapshot({
      supabase: client,
      userId: "user-1",
      kind: "weekly",
      asOfDate: "2026-09-09",
    });

    expect(rpcCalls).toEqual([]);
    expect(updateCalls).toEqual([]);
    expect(snapshot.kind).toBe("weekly");
    expect(snapshot.period.aheadStart).toBe("2026-09-07");
    expect(snapshot.period.aheadEnd).toBe("2026-09-13");
    expect(snapshot.facts.ahead).toMatchObject({ placed: 3, completed: 1 });
    expect(snapshot.details.unscheduledGoals).toEqual([
      { goalId: "goal-read", title: "Read book", endDate: null, category: "Learning" },
    ]);
    expect(snapshot.details.recoverItems).toHaveLength(1);
    expect(snapshot.tasks.ahead).toHaveLength(1);
    expect(snapshot.tasks.overdueOpen).toHaveLength(1);
    expect(mocks.loadRecoveryContext).toHaveBeenCalledWith(expect.objectContaining({ asOfDate: "2026-09-09" }));
  });
});
