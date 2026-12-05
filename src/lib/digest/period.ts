import { normalizeWeekStartsOn } from "@/lib/dates/week-start";
import {
  addDaysToDateString,
  getAnchoredPeriod,
} from "@/lib/goals/periods";

export type DigestKind = "daily" | "weekly" | "monthly";

export interface DigestPeriod {
  kind: DigestKind;
  periodKey: string;
  recapStart: string;
  recapEnd: string;
  recapLabel?: string;
  aheadStart: string;
  aheadEnd: string;
}

/**
 * Daily check-ins recap from the date of the last check-in through yesterday.
 * Digest facts are date-grained, so including that first date avoids pretending
 * we can distinguish work done before and after the prior check-in's timestamp.
 */
export function extendDailyRecapToLastCheckIn(
  period: DigestPeriod,
  lastCheckInDate: string | null
): DigestPeriod {
  if (
    period.kind !== "daily" ||
    lastCheckInDate === null ||
    lastCheckInDate >= period.periodKey
  ) {
    return period;
  }
  return {
    ...period,
    recapStart: lastCheckInDate,
    recapLabel: "Since your last check-in",
  };
}

function buildPeriodForKind(
  kind: DigestKind,
  localDate: string,
  normalizedWeekStartsOn: number
): DigestPeriod {
  if (kind === "monthly") {
    const thisMonth = getAnchoredPeriod(localDate, "monthly", localDate);
    const lastMonthEnd = addDaysToDateString(thisMonth.start, -1);
    return {
      kind: "monthly",
      periodKey: thisMonth.start,
      recapStart: getAnchoredPeriod(lastMonthEnd, "monthly", lastMonthEnd).start,
      recapEnd: lastMonthEnd,
      aheadStart: thisMonth.start,
      aheadEnd: thisMonth.end,
    };
  }
  if (kind === "weekly") {
    const thisWeek = getAnchoredPeriod(localDate, "weekly", localDate, {
      weekStartsOn: normalizedWeekStartsOn,
    });
    return {
      kind: "weekly",
      periodKey: thisWeek.start,
      recapStart: addDaysToDateString(thisWeek.start, -7),
      recapEnd: addDaysToDateString(thisWeek.start, -1),
      aheadStart: thisWeek.start,
      aheadEnd: thisWeek.end,
    };
  }
  const yesterday = addDaysToDateString(localDate, -1);
  return {
    kind: "daily",
    periodKey: localDate,
    recapStart: yesterday,
    recapEnd: yesterday,
    aheadStart: localDate,
    aheadEnd: localDate,
  };
}

/**
 * At most one check-in is owed per open, so the widest cadence that starts today
 * wins: a month start is also a possible week start, and every day is a day
 * start. The narrower check-ins for that date are simply not offered — a month
 * check-in already covers the day and week ahead.
 */
export function resolveDigestPeriod({
  localDate,
  weekStartsOn,
}: {
  localDate: string;
  weekStartsOn: number | null | undefined;
}): DigestPeriod {
  const normalizedWeekStartsOn = normalizeWeekStartsOn(weekStartsOn);
  const thisMonth = getAnchoredPeriod(localDate, "monthly", localDate);
  if (localDate === thisMonth.start) {
    return buildPeriodForKind("monthly", localDate, normalizedWeekStartsOn);
  }

  const thisWeek = getAnchoredPeriod(localDate, "weekly", localDate, {
    weekStartsOn: normalizedWeekStartsOn,
  });
  if (localDate === thisWeek.start) {
    return buildPeriodForKind("weekly", localDate, normalizedWeekStartsOn);
  }

  return buildPeriodForKind("daily", localDate, normalizedWeekStartsOn);
}

/**
 * Resolves a briefing window for an explicit cadence (`daily`, `weekly`, or
 * `monthly`) or custom recap/ahead date bounds, falling back to
 * `resolveDigestPeriod` when no explicit cadence is provided.
 */
export function resolveBriefingPeriod({
  localDate,
  weekStartsOn,
  kind,
  recapStart,
  recapEnd,
  aheadStart,
  aheadEnd,
}: {
  localDate: string;
  weekStartsOn: number | null | undefined;
  kind?: DigestKind;
  recapStart?: string;
  recapEnd?: string;
  aheadStart?: string;
  aheadEnd?: string;
}): DigestPeriod {
  const normalizedWeekStartsOn = normalizeWeekStartsOn(weekStartsOn);
  const base = kind
    ? buildPeriodForKind(kind, localDate, normalizedWeekStartsOn)
    : resolveDigestPeriod({ localDate, weekStartsOn: normalizedWeekStartsOn });

  return {
    ...base,
    ...(recapStart && recapEnd ? { recapStart, recapEnd, recapLabel: "Recap window" } : {}),
    ...(aheadStart && aheadEnd ? { aheadStart, aheadEnd } : {}),
  };
}
