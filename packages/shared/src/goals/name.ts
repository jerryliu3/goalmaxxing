import { z } from "zod";

export const MAX_GOAL_NAME_LENGTH = 80;
export const GOAL_NAME_TOO_LONG_MESSAGE = `Goal name must be ${MAX_GOAL_NAME_LENGTH} characters or fewer.`;

/** Counts Unicode characters, so an emoji counts once. */
export const goalNameLength = (name: string) => Array.from(name.trim()).length;

export function truncateGoalName(name: string) {
  return Array.from(name.trim()).slice(0, MAX_GOAL_NAME_LENGTH).join("").trimEnd();
}

/** Generated, imported and external names are cut to the limit, never rejected for length. */
export const goalNameSchema = z
  .string()
  .trim()
  .min(1, "Title is required.")
  .describe(`Goal name. Longer names are cut to ${MAX_GOAL_NAME_LENGTH} characters.`)
  .transform(truncateGoalName);

/** Forms block an overlong new name or rename; an unchanged existing name stays valid. */
export function goalNameValidationError(name: string, existingName?: string): string | null {
  const trimmed = name.trim();
  if (!trimmed) return "Title is required.";
  if (existingName !== undefined && trimmed === existingName.trim()) return null;
  return goalNameLength(trimmed) > MAX_GOAL_NAME_LENGTH ? GOAL_NAME_TOO_LONG_MESSAGE : null;
}
