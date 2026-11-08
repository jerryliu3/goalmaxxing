import { addDays, differenceInCalendarDays, endOfMonth, format, parseISO } from "date-fns";
import type { Placement } from "@/features/ux-mobile/model";
import { STUDY_NOW, STUDY_TODAY, STUDY_WEEK_START } from "@/features/ux-mobile/seed";

/* Dates ------------------------------------------------------------------ */

export function shiftDate(date: string, days: number) {
  return format(addDays(parseISO(date), days), "yyyy-MM-dd");
}

export function daysBetween(from: string, to: string) {
  return differenceInCalendarDays(parseISO(to), parseISO(from));
}

export function weekdayIndex(date: string) {
  return (parseISO(date).getDay() + 6) % 7;
}

export function weekStartOf(date: string) {
  return shiftDate(date, -weekdayIndex(date));
}

export const WEEK_DATES = Array.from({ length: 7 }, (_, index) => shiftDate(STUDY_WEEK_START, index));

export function isThisWeek(date: string) {
  return date >= STUDY_WEEK_START && date <= WEEK_DATES[6];
}

/** Week starts for the last `count` weeks, oldest first; the last is this week. */
export function recentWeeks(count: number) {
  return Array.from({ length: count }, (_, index) => shiftDate(STUDY_WEEK_START, (index - count + 1) * 7));
}

export function toMinutes(time: string) {
  const [hours, minutes] = time.split(":").map(Number);
  return hours * 60 + minutes;
}

export function monthEnd(date: string) {
  return format(endOfMonth(parseISO(date)), "yyyy-MM-dd");
}

export function lastFridayOfMonth(date: string) {
  const lastDay = monthEnd(date);
  return shiftDate(lastDay, -((weekdayIndex(lastDay) - 4 + 7) % 7));
}

/** Monday-first days covering the month, padded to whole weeks. */
export function monthDays(monthStart: string) {
  const end = monthEnd(monthStart);
  const days: string[] = [];
  for (let date = weekStartOf(monthStart); date <= end || days.length % 7 !== 0; date = shiftDate(date, 1)) {
    days.push(date);
  }
  return days;
}

/* Formatting ------------------------------------------------------------- */

export function formatTime(time: string | null) {
  if (!time) return "Anytime";
  const [hours, minutes] = time.split(":").map(Number);
  const hour = hours % 12 === 0 ? 12 : hours % 12;
  return `${hour}:${String(minutes).padStart(2, "0")} ${hours >= 12 ? "PM" : "AM"}`;
}

export function formatDate(date: string, pattern = "EEE, MMM d") {
  return format(parseISO(date), pattern);
}

export function weekOfLabel(weekStart: string) {
  return weekStart === STUDY_WEEK_START ? "This week" : `Week of ${formatDate(weekStart, "MMM d")}`;
}

export function dayLabel(date: string) {
  const diff = daysBetween(STUDY_TODAY, date);
  if (diff === 0) return "Today";
  if (diff === 1) return "Tomorrow";
  if (diff === -1) return "Yesterday";
  return isThisWeek(date) ? formatDate(date, "EEEE") : formatDate(date);
}

/** `dayLabel` for use mid-sentence: relative words lowercase, weekdays and dates as-is. */
export function dayPhrase(date: string) {
  const label = dayLabel(date);
  return ["Today", "Tomorrow", "Yesterday"].includes(label) ? label.toLowerCase() : label;
}

export function placementLabel(placement: Placement) {
  return `${dayLabel(placement.date)} · ${formatTime(placement.time)}`;
}

export function relativeTime(time: string | null) {
  if (!time) return null;
  const minutes = toMinutes(time) - toMinutes(STUDY_NOW);
  if (minutes === 0) return "now";
  const span = Math.abs(minutes);
  const amount = span < 60 ? `${span} min` : `${Math.round(span / 60)} hr`;
  return minutes > 0 ? `in ${amount}` : `${amount} ago`;
}
