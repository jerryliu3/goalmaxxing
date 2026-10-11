import { describe, expect, it } from "vitest";
import { buildActiveGoalIndexes } from "@/features/planner/calendar-entries";
import { selectPlannerCalendarStoreProjection } from "@/features/planner/calendar-store-selectors";
import {
  draftCommandReducer,
  initialDraftCommandState,
  type DraftCommandState,
} from "@/features/planner/draft-command-reducer";
import {
  buildGoalViewSessions,
  selectGoalViewGoals,
} from "@/features/planner/goal-view/goal-view-model";
import { selectPlannerDraftSessionModel } from "@/features/planner/planner-draft-session-model";
import {
  buildPlannerContext,
  buildPlannerDayEntry,
  buildPlannerWorkUnit,
} from "@/features/planner/test-fixtures";
import { buildGoal } from "@/lib/goals/goal-test-fixtures";

const today = "2026-10-11";

describe("draft sessions across Goal View context reloads", () => {
  it.each(["milestone:1", "milestone:2", "total:1"])(
    "keeps %s visible and marked draft when its saved source is outside the new window",
    (unitKey) => {
      const goal = buildGoal({
        id: "goal-1",
        start_date: "2026-01-01",
        end_date: "2027-01-31",
      });
      const entry = buildPlannerDayEntry({
        key: `goal-1:${unitKey}`,
        unitKey,
        activeGoal: {
          id: goal.id,
          goal_id: goal.id,
          original_goal_id: goal.id,
          title: goal.title,
          category: goal.category,
          color: goal.color,
          start_date: goal.start_date,
          end_date: goal.end_date,
          requirement_fingerprint: "requirement",
        },
        activeItem: {
          id: "item",
          plan_goal_id: goal.id,
          unit_key: unitKey,
          requirement_kind: "deadline_total",
          scheduled_date: "2027-01-10",
          original_scheduled_date: "2027-01-10",
          locked: false,
          revision: 0,
        },
      });
      const unit = buildPlannerWorkUnit({ unitKey, scheduledDate: "2027-01-10" });
      const state = draftCommandReducer(initialDraftCommandState, {
        type: "upsert_move",
        goalId: goal.id,
        unitKey,
        sourceDate: "2027-01-10",
        scheduledDate: today,
        source: { entry, unit },
      });
      // The freshly loaded Goal View has neither this unit nor its persisted item.
      const context = buildPlannerContext({
        workUnits: [],
        overrides: { asOfDate: today },
      });
      const model = selectPlannerDraftSessionModel({
        context,
        draftPreview: null,
        draftPolicy: null,
        draftCommandState: state,
        currentScopeMonth: "2026-10",
      });
      expect(model.draftWindowUnitByEntryKey.get(entry.key)).toEqual(unit);
      expect(model.effectivePreview).toEqual(context.preview);

      const indexes = buildActiveGoalIndexes([entry.activeGoal!]);
      const project = (draftCommandState: DraftCommandState) =>
        selectPlannerCalendarStoreProjection({
          context,
          effectivePreview: model.effectivePreview,
          draftCommandState,
          activeGoalsByPlanGoalId: indexes.byPlanGoalId,
          activeGoalsByOriginalGoalId: indexes.byOriginalGoalId,
        });
      const projection = project(state);
      const sessions = buildGoalViewSessions(
        [today],
        (day) => projection.entriesByDate.get(day) ?? []
      );
      expect(sessions).toHaveLength(1);
      expect(sessions[0]).toMatchObject({ goalId: goal.id, date: today, draft: true });
      expect(sessions[0].entry.activeItem?.id).toBe("item");
      expect(
        selectGoalViewGoals([goal], sessions, { includePast: false, today })
      ).toEqual([goal]);

      const cleared = project(draftCommandReducer(state, { type: "clear" }));
      expect(cleared.entriesByDate.get(today)).toBeUndefined();
    }
  );
});
