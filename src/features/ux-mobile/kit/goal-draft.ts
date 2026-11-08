import { getCategorySwatchColor, type CategoryPresetId } from "@/lib/goals/category";
import type { GoalCreationFields } from "@/lib/goals/creation-model";
import type { GoalDifficulty } from "@/lib/goals/types";

export type DraftCategory = Exclude<CategoryPresetId, "other">;

/** A weekly goal being created in the prototype. */
export interface GoalDraft {
  title: string;
  category: DraftCategory;
  /** Sessions a week. */
  count: number;
  difficulty: GoalDifficulty;
  /** yyyy-MM-dd, or "" for no end date. */
  until: string;
}

export const NEW_GOAL_DRAFT: GoalDraft = { title: "", category: "health", count: 3, difficulty: "medium", until: "" };

export const MAX_DRAFT_COUNT = 6;

/** The production goal card's creation fields for a draft. */
export function draftCardFields(base: GoalCreationFields, draft: GoalDraft): GoalCreationFields {
  return {
    ...base,
    title: draft.title,
    category_selection: draft.category,
    color: getCategorySwatchColor(draft.category),
    recurrence_interval: "weekly",
    target_count: String(draft.count),
    difficulty: draft.difficulty,
    end_date: draft.until,
  };
}
