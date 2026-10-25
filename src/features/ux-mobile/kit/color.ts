import type { CSSProperties } from "react";
import { goalCategoryPair, type GoalCategoryKey } from "@cadence/shared/brand";

/** The category's strong hue, for chart marks, dots, and progress fills. */
export function categoryInk(category: GoalCategoryKey) {
  return goalCategoryPair(category).pigment;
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
