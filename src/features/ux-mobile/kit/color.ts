import type { CSSProperties } from "react";
import { GOAL_CATEGORY_PALETTE, goalCategoryPair, type GoalCategoryKey } from "@cadence/shared/brand";

const CATEGORY_ORDER = Object.keys(GOAL_CATEGORY_PALETTE) as GoalCategoryKey[];

/** The category's strong hue, for chart marks, dots, and progress fills. */
export function categoryInk(category: GoalCategoryKey) {
  return goalCategoryPair(category).pigment;
}

/** Counts as chart segments in palette order, so stacks line up from bar to bar. */
export function categorySegments(counts: Partial<Record<GoalCategoryKey, number>>) {
  return CATEGORY_ORDER.filter((category) => (counts[category] ?? 0) > 0).map((category) => ({
    key: category,
    value: counts[category] ?? 0,
    color: categoryInk(category),
  }));
}

/** A category badge or tile: the authored surface with its paired ink. */
export function categoryTile(category: GoalCategoryKey): CSSProperties {
  const { surface, ink } = goalCategoryPair(category);
  return { backgroundColor: surface, color: ink };
}

/** Exposes the category hue as `--cat` so CSS can mix washes from it. */
export function categoryVars(category: GoalCategoryKey): CSSProperties {
  const { surface, ink, pigment } = goalCategoryPair(category);
  return { "--cat": pigment, "--cat-surface": surface, "--cat-ink": ink } as CSSProperties;
}
