import { describe, expect, it } from "vitest";
import { buildGoalForecast, DEFAULT_FORECAST_HORIZONS_DAYS, normalizeForecastHorizons } from "./forecast";
import type { Completion, Goal } from "./types";

function makeGoal(overrides: Partial<Goal> = {}): Goal {
  return {
    id: "goal-1",
    owner_id: "user-1",
    title: "Goal",
    description: null,
    category: "Personal",
    category_key: "personal",
    color: null,
    reward_text: null,
    frequency_type: "recurring",
    recurrence_interval: "weekly",
    target_count: 3,
    target_basis: "period",
    milestone_names: null,
    start_date: "2026-09-01",
    end_date: null,
    default_local_time: null,
    photo_path: null,
    team_id: null,
    is_private: true,
    difficulty: "medium",
    plaque_target: null,
    is_deleted: false,
    archived_at: null,
    created_at: "2026-09-01T00:00:00Z",
    updated_at: "2026-09-01T00:00:00Z",
    ...overrides,
  };
}

function makeCompletion(goalId: string, completedOn: string, id = `${goalId}-${completedOn}`): Completion {
  return {
    id,
    goal_id: goalId,
    user_id: "user-1",
    completed_on: completedOn,
    planner_unit_key: null,
    source: "manual",
    created_at: `${completedOn}T12:00:00Z`,
  };
}

describe("buildGoalForecast", () => {
  it("normalizes default 1/7/30/90 day horizons and custom horizons", () => {
    expect(normalizeForecastHorizons()).toEqual([...DEFAULT_FORECAST_HORIZONS_DAYS]);
    expect(normalizeForecastHorizons([30, 14, 30, 3, 9999])).toEqual([3, 14, 30]);
  });

  it("buckets goals across 1d, 7d, 30d, 90d, and ongoing horizons with risk status", () => {
    const asOfDate = "2026-09-10";
    const goals: Goal[] = [
      makeGoal({
        id: "g-today",
        title: "Finish sprint",
        frequency_type: "fixed_milestones",
        recurrence_interval: null,
        target_basis: "lifetime",
        target_count: 2,
        end_date: "2026-09-10",
      }),
      makeGoal({
        id: "g-week",
        title: "Ship report",
        frequency_type: "recurring",
        recurrence_interval: "daily",
        target_basis: "lifetime",
        target_count: 4,
        end_date: "2026-09-15",
      }),
      makeGoal({
        id: "g-month",
        title: "Read 10 chapters",
        frequency_type: "recurring",
        recurrence_interval: "daily",
        target_basis: "lifetime",
        target_count: 10,
        end_date: "2026-10-02",
      }),
      makeGoal({
        id: "g-quarter",
        title: "Half marathon",
        frequency_type: "fixed_milestones",
        recurrence_interval: null,
        target_basis: "lifetime",
        target_count: 6,
        end_date: "2026-11-30",
      }),
      makeGoal({
        id: "g-ongoing",
        title: "Run 3x/wk",
        frequency_type: "recurring",
        recurrence_interval: "weekly",
        target_basis: "period",
        target_count: 3,
        end_date: null,
      }),
    ];

    const completions: Completion[] = [
      makeCompletion("g-today", "2026-09-05"),
      makeCompletion("g-week", "2026-09-06"),
      makeCompletion("g-ongoing", "2026-09-07"),
    ];

    const persistedItems = [
      { goal_id: "g-today", unit_key: "m2", scheduled_date: "2026-09-10", locked: false },
      { goal_id: "g-week", unit_key: "u2", scheduled_date: "2026-09-11", locked: false },
      { goal_id: "g-week", unit_key: "u3", scheduled_date: "2026-09-13", locked: false },
      { goal_id: "g-week", unit_key: "u4", scheduled_date: "2026-09-14", locked: false },
      { goal_id: "g-ongoing", unit_key: "w2", scheduled_date: "2026-09-10", locked: false },
      { goal_id: "g-ongoing", unit_key: "w3", scheduled_date: "2026-09-12", locked: false },
    ];

    const result = buildGoalForecast({
      goals,
      completions,
      persistedItems,
      asOfDate,
      timezone: "UTC",
      weekStartsOn: 1,
      subjectUserId: "user-1",
      plannerVisibility: "full",
    });

    expect(result.horizonsDays).toEqual([1, 7, 30, 90]);
    expect(result.horizons.map((h) => ({ label: h.label, ending: h.endingGoalCount, scheduled: h.scheduledSessionCount }))).toEqual([
      { label: "1d", ending: 1, scheduled: 2 },
      { label: "7d", ending: 2, scheduled: 6 },
      { label: "30d", ending: 3, scheduled: 6 },
      { label: "90d", ending: 4, scheduled: 6 },
    ]);

    const byId = new Map(result.goals.map((g) => [g.goalId, g]));
    expect(byId.get("g-today")?.horizonBucket).toBe("1d");
    expect(byId.get("g-today")?.riskStatus).toBe("on_track");
    expect(byId.get("g-week")?.horizonBucket).toBe("7d");
    expect(byId.get("g-week")?.remainingRequiredUnits).toBe(3);
    expect(byId.get("g-month")?.horizonBucket).toBe("30d");
    expect(byId.get("g-month")?.unscheduledNeededCount).toBe(10);
    expect(byId.get("g-month")?.riskStatus).toBe("behind");
    expect(byId.get("g-quarter")?.horizonBucket).toBe("90d");
    expect(byId.get("g-ongoing")?.horizonBucket).toBe("ongoing");
    expect(byId.get("g-ongoing")?.currentPeriodRemainingUnits).toBe(2);
    expect(byId.get("g-ongoing")?.unscheduledNeededCount).toBe(0);
  });

  it("supports custom horizons, endingWithinDays filters, and partner forecasts without planner leakage", () => {
    const goals: Goal[] = [
      makeGoal({ id: "g-1", title: "14-day sprint", end_date: "2026-09-20", target_count: 5, target_basis: "lifetime" }),
      makeGoal({ id: "g-2", title: "Later goal", end_date: "2026-11-20", target_count: 5, target_basis: "lifetime" }),
    ];

    const result = buildGoalForecast({
      goals,
      completions: [],
      asOfDate: "2026-09-10",
      timezone: "UTC",
      weekStartsOn: 1,
      subjectUserId: "partner-1",
      plannerVisibility: "none",
      horizonsDays: [14, 45],
      filter: { endingWithinDays: 14 },
    });

    expect(result.horizonsDays).toEqual([14, 45]);
    expect(result.goals).toHaveLength(1);
    expect(result.goals[0]).toMatchObject({
      goalId: "g-1",
      horizonBucket: "14d",
      scheduledUpcomingCount: null,
      unscheduledNeededCount: null,
      missedRecoverableCount: null,
    });
    expect(result.horizons[0]?.scheduledSessionCount).toBeNull();
  });

  it("computes bounded cadence remaining units without letting past surplus erase future periods", () => {
    const goals: Goal[] = [
      makeGoal({
        id: "g-bounded-cadence",
        title: "Run 2x/wk in Sept",
        frequency_type: "recurring",
        recurrence_interval: "weekly",
        target_basis: "period",
        target_count: 2,
        start_date: "2026-09-07", // Monday
        end_date: "2026-09-27", // 3 weeks total: W1 (Sep 7-13), W2 (Sep 14-20), W3 (Sep 21-27)
      }),
    ];
    // 4 completions in Week 1 (surplus of 2 over target 2) should NOT reduce Week 2 or Week 3.
    const completions: Completion[] = [
      makeCompletion("g-bounded-cadence", "2026-09-07"),
      makeCompletion("g-bounded-cadence", "2026-09-08"),
      makeCompletion("g-bounded-cadence", "2026-09-09"),
      makeCompletion("g-bounded-cadence", "2026-09-10"),
      makeCompletion("g-bounded-cadence", "2026-09-14"), // 1 of 2 in Week 2
    ];
    const result = buildGoalForecast({
      goals,
      completions,
      persistedItems: [
        { goal_id: "g-bounded-cadence", unit_key: "w2-2", scheduled_date: "2026-09-17", locked: false },
      ],
      asOfDate: "2026-09-15",
      timezone: "UTC",
      weekStartsOn: 1,
      subjectUserId: "user-1",
      plannerVisibility: "full",
      horizonsDays: [30],
    });

    expect(result.goals[0]).toMatchObject({
      goalId: "g-bounded-cadence",
      currentPeriodRemainingUnits: 1,
      // 1 remaining in Week 2 + 2 in Week 3 = 3
      remainingRequiredUnits: 3,
      unscheduledNeededCount: 0,
    });
  });
});
