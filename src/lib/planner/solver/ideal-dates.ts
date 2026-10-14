import {
  addDaysToDateString,
  compareDateStrings,
  differenceInDateStrings,
} from "@/lib/goals/periods";
import { canonicalHash } from "@/lib/planner/canonical";
import type { DateWindow } from "@/lib/planner/dates";

function stableIndex(value: unknown, length: number) {
  return Number.parseInt(canonicalHash(value).slice(0, 8), 16) % length;
}

function canonicalCandidateDates(candidateDates: string[]) {
  return Array.from(new Set(candidateDates)).sort();
}

function nearestCandidate(target: string, candidateDates: string[]) {
  let nearest: string | null = null;
  let nearestDistance = Number.POSITIVE_INFINITY;
  for (const candidate of canonicalCandidateDates(candidateDates)) {
    const distance = Math.abs(differenceInDateStrings(candidate, target));
    if (distance < nearestDistance) {
      nearest = candidate;
      nearestDistance = distance;
    }
  }
  return nearest;
}

export function computeLifetimeIdealDate({
  goalId,
  ordinal,
  targetCount,
  remainingLifetime,
  candidateDates,
}: {
  goalId: string;
  ordinal: number;
  targetCount: number;
  remainingLifetime: DateWindow;
  candidateDates: string[];
}): string | null {
  if (
    !Number.isSafeInteger(targetCount) ||
    targetCount <= 0 ||
    !Number.isSafeInteger(ordinal) ||
    ordinal <= 0 ||
    ordinal > targetCount
  ) {
    throw new RangeError("Ordinal must fall within a positive target count.");
  }
  if (candidateDates.length === 0) {
    return null;
  }

  const lifetimeDays =
    differenceInDateStrings(
      remainingLifetime.end,
      remainingLifetime.start
    ) + 1;
  if (lifetimeDays <= 0) {
    return null;
  }

  const segmentStart = Math.floor(
    ((ordinal - 1) * lifetimeDays) / targetCount
  );
  const segmentEnd = Math.floor((ordinal * lifetimeDays) / targetCount);
  const segmentLength = segmentEnd - segmentStart;
  const targetIndex =
    segmentLength > 0
      ? segmentStart + stableIndex(goalId, segmentLength)
      : Math.min(
          Math.floor(((ordinal - 0.5) * lifetimeDays) / targetCount),
          lifetimeDays - 1
        );
  const target = addDaysToDateString(remainingLifetime.start, targetIndex);

  return nearestCandidate(target, candidateDates);
}

/**
 * Earliest day that can hold a session. Rest days and blackouts are skipped
 * when any open day remains.
 */
export function earliestAdmissibleDate(
  candidateDates: string[],
  dateCost: (date: string) => number = () => 0
): string | null {
  const candidates = canonicalCandidateDates(candidateDates);
  if (candidates.length === 0) {
    return null;
  }
  return candidates.find((date) => dateCost(date) === 0) ?? candidates[0]!;
}

/**
 * A freshly planned lifetime sequence pins session 1 to the opening day and
 * spreads every later session from the next day through the end date.
 */
export function computeFreshLifetimeIdealDate({
  goalId,
  ordinal,
  targetCount,
  openingAnchor,
  lifetimeEnd,
  candidateDates,
}: {
  goalId: string;
  ordinal: number;
  targetCount: number;
  openingAnchor: string;
  lifetimeEnd: string;
  candidateDates: string[];
}): string | null {
  if (candidateDates.length === 0) {
    return null;
  }
  if (ordinal <= 1 || targetCount <= 1) {
    return nearestCandidate(openingAnchor, candidateDates);
  }

  const spreadStart = addDaysToDateString(openingAnchor, 1);
  const laterCandidates = candidateDates.filter((date) => date > openingAnchor);
  const spreadCandidates =
    laterCandidates.length > 0 ? laterCandidates : candidateDates;
  if (compareDateStrings(spreadStart, lifetimeEnd) > 0) {
    return nearestCandidate(lifetimeEnd, spreadCandidates);
  }

  return computeLifetimeIdealDate({
    goalId,
    ordinal: ordinal - 1,
    targetCount: targetCount - 1,
    remainingLifetime: { start: spreadStart, end: lifetimeEnd },
    candidateDates: spreadCandidates,
  });
}

export function computeCadenceIdealDate({
  goalId,
  periodKey,
  candidateDates,
}: {
  goalId: string;
  periodKey: string;
  candidateDates: string[];
}): string | null {
  const candidates = canonicalCandidateDates(candidateDates);
  if (candidates.length === 0) {
    return null;
  }
  return candidates[
    stableIndex({ goalId, periodKey }, candidates.length)
  ]!;
}
