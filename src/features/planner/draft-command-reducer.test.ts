import { describe, expect, it } from "vitest";
import {
  draftCommandReducer,
  initialDraftCommandState,
  selectDraftCommands,
} from "@/features/planner/draft-command-reducer";
import {
  buildPlannerDayEntry,
  buildPlannerWorkUnit,
} from "@/features/planner/test-fixtures";

describe("draftCommandReducer remove_entries", () => {
  it("removes all command kinds for targeted entries only", () => {
    let state = initialDraftCommandState;
    state = draftCommandReducer(state, {
      type: "upsert_move",
      goalId: "goal-a",
      unitKey: "unit-1",
      scheduledDate: "2026-08-03",
      sourceDate: "2026-08-01",
    });
    state = draftCommandReducer(state, {
      type: "clear_time_override",
      goalId: "goal-a",
      unitKey: "unit-1",
    });
    state = draftCommandReducer(state, {
      type: "upsert_time_override",
      goalId: "goal-b",
      unitKey: "unit-2",
      localTime: "09:30",
    });

    const next = draftCommandReducer(state, {
      type: "remove_entries",
      entries: [{ goalId: "goal-a", unitKey: "unit-1" }],
    });

    const commands = selectDraftCommands(next);
    expect(
      commands.some(
        (command) =>
          command.goalId === "goal-a" &&
          "unitKey" in command &&
          command.unitKey === "unit-1"
      )
    ).toBe(false);
    expect(commands).toHaveLength(1);
    expect(commands[0]).toMatchObject({
      goalId: "goal-b",
      unitKey: "unit-2",
      kind: "set_item_time_override",
      localTime: "09:30",
    });
  });
});

describe("draftCommandReducer global commands", () => {
  it("keeps a later move for the same unit instead of isolating by month", () => {
    let state = initialDraftCommandState;
    state = draftCommandReducer(state, {
      type: "upsert_move",
      goalId: "goal-a",
      unitKey: "unit-1",
      scheduledDate: "2026-08-03",
      sourceDate: "2026-08-03",
    });
    state = draftCommandReducer(state, {
      type: "upsert_move",
      goalId: "goal-a",
      unitKey: "unit-1",
      scheduledDate: "2026-09-02",
      sourceDate: "2026-09-02",
    });

    expect(selectDraftCommands(state)).toHaveLength(1);
    expect(selectDraftCommands(state)[0]).toMatchObject({
      kind: "move_item",
      scheduledDate: "2026-09-02",
      sourceDate: "2026-08-03",
    });
  });
});

describe("draft move source lifetime", () => {
  const source = {
    entry: buildPlannerDayEntry(),
    unit: buildPlannerWorkUnit(),
  };
  const action = {
    type: "upsert_move" as const,
    goalId: "goal-1",
    unitKey: "unit-1",
    sourceDate: "2026-08-01",
    scheduledDate: "2026-08-06",
    source,
  };

  it("retains the original source when a draft moves again", () => {
    const state = draftCommandReducer(initialDraftCommandState, action);
    const next = draftCommandReducer(state, {
      ...action,
      scheduledDate: "2026-08-07",
      source: { ...source, entry: buildPlannerDayEntry({ goalTitle: "Changed" }) },
    });
    expect(next.moveSources["goal-1:unit-1"]).toEqual(source);
    expect(next.commands[0]).not.toHaveProperty("source");
  });

  it.each([
    {
      type: "remove_kind" as const,
      kind: "move_item" as const,
      goalId: "goal-1",
      unitKey: "unit-1",
    },
    {
      type: "remove_entries" as const,
      entries: [{ goalId: "goal-1", unitKey: "unit-1" }],
    },
    { type: "clear" as const },
  ])("releases source metadata when a move is removed ($type)", (removal) => {
    const state = draftCommandReducer(initialDraftCommandState, action);
    expect(draftCommandReducer(state, removal).moveSources).toEqual({});
  });
});
