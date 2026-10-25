import type { GoalCategoryKey } from "@cadence/shared/brand";
import {
  dayPhrase,
  daysBetween,
  isThisWeek,
  lastFridayOfMonth,
  monthEnd,
  shiftDate,
  WEEK_DATES,
  weekdayIndex,
  weekStartOf,
} from "@/features/ux-mobile/format";
import {
  STUDY_CHALLENGES,
  STUDY_FINISHED_GOALS,
  STUDY_GOALS,
  STUDY_NOW,
  STUDY_PEOPLE,
  STUDY_QUEST,
  STUDY_RECOVERY_OPTIONS,
  STUDY_SCORE_SERIES,
  STUDY_SEASON,
  STUDY_SESSIONS,
  STUDY_TEAM,
  STUDY_TODAY,
  STUDY_USER,
  STUDY_WEEK_START,
  type Effort,
  type StudyChallenge,
  type StudyGoal,
  type StudyMedal,
  type StudyMoment,
} from "@/features/ux-mobile/seed";

export interface Placement {
  date: string;
  time: string | null;
}

export type SessionStatus = "done" | "open" | "missed" | "upcoming";

export interface SessionView {
  id: string;
  goal: StudyGoal;
  date: string;
  time: string | null;
  done: boolean;
  status: SessionStatus;
  draft: "move" | "let-go" | null;
  movedFrom: Placement | null;
  /** Only this week's sessions accept completion and recovery. */
  live: boolean;
}

export interface StudyState {
  completed: Record<string, boolean>;
  placements: Record<string, Placement>;
  letGo: Record<string, true>;
  draft: Record<string, Placement | "let-go">;
  kudos: Record<string, true>;
  joined: Record<string, boolean>;
  cheered: Record<string, true>;
  pinned: Record<string, boolean>;
  checkIn: "pending" | "skipped" | "opened";
}

export type StudyAction =
  | { type: "toggle-complete"; id: string }
  | { type: "stage-move"; id: string; placement: Placement }
  | { type: "stage-let-go"; id: string }
  | { type: "unstage"; id: string }
  | { type: "save" }
  | { type: "discard" }
  | { type: "toggle-kudos"; id: string }
  | { type: "toggle-join"; id: string }
  | { type: "cheer"; id: string }
  | { type: "toggle-pin"; id: string }
  | { type: "check-in"; value: "skipped" | "opened" };

export const INITIAL_STUDY_STATE: StudyState = {
  completed: {},
  placements: {},
  letGo: {},
  draft: {},
  kudos: {},
  joined: {},
  cheered: {},
  pinned: {},
  checkIn: "pending",
};

export const WEEKDAY_SHORT = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
export const WEEKDAY_LETTER = ["M", "T", "W", "T", "F", "S", "S"];
export const EFFORT_XP: Record<Effort, number> = { easy: 10, medium: 20, hard: 30 };
export const EFFORT_LABEL: Record<Effort, string> = { easy: "Easy", medium: "Medium", hard: "Hard" };
export const STATUS_LABEL: Record<SessionStatus, string> = {
  done: "Done",
  missed: "Missed",
  open: "Later today",
  upcoming: "Planned",
};

/** The last check-in was presented Tuesday morning, so today's daily recap covers Tue–Wed. */
export const CHECK_IN_RANGE = { from: "2026-10-20", to: "2026-10-21" } as const;

/* Goals lookup ----------------------------------------------------------- */

export function cadenceLabel(goal: StudyGoal) {
  if (goal.kind === "task") return goal.until ? `Due ${dayPhrase(goal.until)}` : "Task";
  if (!goal.cadence) return "Flexible";
  if (goal.cadence.per === "month") return goal.cadence.count === 1 ? "Monthly" : `${goal.cadence.count}× a month`;
  return goal.cadence.count === 7 ? "Daily" : `${goal.cadence.count}× a week`;
}

export function scheduleLabel(goal: StudyGoal) {
  if (goal.kind === "task" || goal.cadence?.per === "month") return goal.note;
  return goal.days.map((day) => WEEKDAY_SHORT[day]).join(" · ");
}

export function goalById(id: string) {
  const goal = STUDY_GOALS.find((item) => item.id === id);
  if (!goal) throw new Error(`Unknown study goal: ${id}`);
  return goal;
}

/* Generated history ------------------------------------------------------ */

interface StoredSession {
  id: string;
  goalId: string;
  date: string;
  time: string | null;
  done: boolean;
}

function seedOffset(id: string) {
  return [...id].reduce((sum, char) => sum + char.charCodeAt(0), 0);
}

function pastSessionsFor(goal: StudyGoal): StoredSession[] {
  if (goal.kind === "task" || !goal.cadence) return [];
  const sessions: StoredSession[] = [];
  const offset = seedOffset(goal.id);
  const windowDone = (date: string) => {
    const weeksAgo = daysBetween(weekStartOf(date), STUDY_WEEK_START) / 7;
    return weeksAgo <= goal.history.length ? goal.history[goal.history.length - weeksAgo] : null;
  };

  if (goal.cadence.per === "month") {
    for (let month = goal.startedOn; month < STUDY_WEEK_START; month = shiftDate(lastFridayOfMonth(month), 7)) {
      const date = lastFridayOfMonth(month);
      if (date < goal.startedOn || date >= STUDY_WEEK_START) continue;
      const recent = windowDone(date);
      const done = recent === null ? (offset + daysBetween(goal.startedOn, date)) % 5 !== 0 : recent > 0;
      sessions.push({ id: `${goal.id}-${date}`, goalId: goal.id, date, time: goal.time, done });
    }
    return sessions;
  }

  for (let week = weekStartOf(goal.startedOn); week < STUDY_WEEK_START; week = shiftDate(week, 7)) {
    const dates = goal.days.map((day) => shiftDate(week, day)).filter((date) => date >= goal.startedOn);
    if (dates.length === 0) continue;
    const weekNumber = daysBetween(goal.startedOn, week) / 7;
    const recent = windowDone(week);
    const doneCount = Math.min(
      dates.length,
      recent ?? dates.length - ((offset + Math.round(weekNumber)) % 6 === 0 ? 1 : 0)
    );
    const rotation = offset + Math.round(weekNumber);
    dates.forEach((date, index) => {
      sessions.push({
        id: `${goal.id}-${date}`,
        goalId: goal.id,
        date,
        time: goal.time,
        done: (index + rotation) % dates.length < doneCount,
      });
    });
  }
  return sessions;
}

const PAST_SESSIONS: StoredSession[] = STUDY_GOALS.flatMap(pastSessionsFor);
const PAST_BY_DATE = new Map<string, StoredSession[]>();
for (const session of PAST_SESSIONS) {
  PAST_BY_DATE.set(session.date, [...(PAST_BY_DATE.get(session.date) ?? []), session]);
}
export const FIRST_ACTIVE_DATE = PAST_SESSIONS.reduce(
  (earliest, session) => (session.date < earliest ? session.date : earliest),
  STUDY_WEEK_START
);

function futureSessionsOn(date: string): StoredSession[] {
  return STUDY_GOALS.flatMap((goal) => {
    if (goal.kind === "task" || !goal.cadence) return [];
    if (goal.until && date > goal.until) return [];
    const scheduled =
      goal.cadence.per === "month" ? lastFridayOfMonth(date) === date : goal.days.includes(weekdayIndex(date));
    return scheduled ? [{ id: `${goal.id}-${date}`, goalId: goal.id, date, time: goal.time, done: false }] : [];
  });
}

function sortSessions<T extends { date: string; time: string | null }>(sessions: T[]) {
  return [...sessions].sort(
    (left, right) =>
      left.date.localeCompare(right.date) || (left.time ?? "99:99").localeCompare(right.time ?? "99:99")
  );
}

function statusFor(date: string, done: boolean): SessionStatus {
  if (done) return "done";
  if (date < STUDY_TODAY) return "missed";
  return date === STUDY_TODAY ? "open" : "upcoming";
}

function storedView(session: StoredSession): SessionView {
  return {
    id: session.id,
    goal: goalById(session.goalId),
    date: session.date,
    time: session.time,
    done: session.done,
    status: statusFor(session.date, session.done),
    draft: null,
    movedFrom: null,
    live: false,
  };
}

/* This week -------------------------------------------------------------- */

export function isSessionDone(state: StudyState, id: string) {
  const seed = STUDY_SESSIONS.find((session) => session.id === id);
  return state.completed[id] ?? seed?.done ?? false;
}

export function weekSessions(state: StudyState): SessionView[] {
  const sessions = STUDY_SESSIONS.filter((seed) => !state.letGo[seed.id]).map((seed): SessionView => {
    const draft = state.draft[seed.id];
    const saved = state.placements[seed.id];
    const placement = draft && draft !== "let-go" ? draft : saved ?? { date: seed.date, time: seed.time };
    const moved = placement.date !== seed.date || placement.time !== seed.time;
    const done = state.completed[seed.id] ?? seed.done;
    return {
      id: seed.id,
      goal: goalById(seed.goalId),
      date: placement.date,
      time: placement.time,
      done,
      status: statusFor(placement.date, done),
      draft: draft === "let-go" ? "let-go" : draft ? "move" : null,
      movedFrom: moved ? { date: seed.date, time: seed.time } : null,
      live: true,
    };
  });
  return sortSessions(sessions);
}

/** Sessions that still count toward the plan once staged changes apply. */
function plannedSessions(state: StudyState) {
  return weekSessions(state).filter((session) => session.draft !== "let-go");
}

export function daySessions(state: StudyState, date: string): SessionView[] {
  if (isThisWeek(date)) return weekSessions(state).filter((session) => session.date === date);
  if (date < STUDY_WEEK_START) return sortSessions(PAST_BY_DATE.get(date) ?? []).map(storedView);
  return sortSessions(futureSessionsOn(date)).map(storedView);
}

export function todaySessions(state: StudyState) {
  return daySessions(state, STUDY_TODAY);
}

export function percentOf(done: number, planned: number) {
  return planned > 0 ? Math.round((done / planned) * 100) : 0;
}

export function progressOf(sessions: SessionView[]) {
  const counted = sessions.filter((session) => session.draft !== "let-go");
  return { done: counted.filter((session) => session.done).length, planned: counted.length };
}

export function weekProgress(state: StudyState) {
  return progressOf(plannedSessions(state));
}

export function todayProgress(state: StudyState) {
  return progressOf(todaySessions(state));
}

export function slippedSessions(state: StudyState) {
  return weekSessions(state).filter((session) => session.status === "missed" && session.draft === null);
}

export function draftCount(state: StudyState) {
  return Object.keys(state.draft).length;
}

export function recoveryOptions(sessionId: string): Placement[] {
  return STUDY_RECOVERY_OPTIONS[sessionId] ?? [];
}

export function nextSession(state: StudyState) {
  const now = STUDY_NOW;
  return (
    plannedSessions(state).find(
      (session) =>
        !session.done &&
        (session.date > STUDY_TODAY || (session.date === STUDY_TODAY && (session.time === null || session.time >= now)))
    ) ?? null
  );
}

export function busiestDay(state: StudyState) {
  return WEEK_DATES.filter((date) => date > STUDY_TODAY)
    .map((date) => ({ date, count: daySessions(state, date).filter((session) => session.draft !== "let-go").length }))
    .reduce((best, day) => (day.count > best.count ? day : best), { date: STUDY_TODAY, count: 0 });
}

export interface DaySummary {
  sessions: SessionView[];
  done: number;
  missed: number;
  left: number;
  /** "3 left", "1 missed", "All done", "2 of 3 done", "2 planned" or "Nothing planned". */
  status: string;
}

/** Only this week's slips are recoverable; older misses read as a plain count. */
export function summarizeDay(date: string, sessions: SessionView[]): DaySummary {
  const counted = sessions.filter((session) => session.draft !== "let-go");
  const done = counted.filter((session) => session.done).length;
  const missed = counted.filter(
    (session) => session.live && session.status === "missed" && session.draft === null
  ).length;
  const left = counted.filter((session) => !session.done && session.status !== "missed").length;
  const status =
    counted.length === 0
      ? "Nothing planned"
      : missed > 0
        ? `${missed} missed`
        : date > STUDY_TODAY
          ? `${counted.length} planned`
          : left > 0
            ? `${left} left`
            : done === counted.length
              ? "All done"
              : `${done} of ${counted.length} done`;
  return { sessions: counted, done, missed, left, status };
}

/* Goals ------------------------------------------------------------------ */

export const MAX_PINS = 4;

export function isPinned(state: StudyState, goal: StudyGoal) {
  return state.pinned[goal.id] ?? goal.pinned;
}

export function pinnedCount(state: StudyState) {
  return STUDY_GOALS.filter((goal) => isPinned(state, goal)).length;
}

export function goalWeek(state: StudyState, goalId: string) {
  const sessions = plannedSessions(state).filter((session) => session.goal.id === goalId);
  return { ...progressOf(sessions), sessions };
}

export function goalNext(state: StudyState, goalId: string) {
  return goalWeek(state, goalId).sessions.find((session) => !session.done && session.status !== "missed") ?? null;
}

export function goalLifetime(state: StudyState, goalId: string) {
  const past = PAST_SESSIONS.filter((session) => session.goalId === goalId && session.done).length;
  return past + goalWeek(state, goalId).done;
}

/** A goal's latest finished sessions, newest first. */
export function goalHistory(state: StudyState, goalId: string, limit = 5) {
  const past = PAST_SESSIONS.filter((session) => session.goalId === goalId && session.done).map(storedView);
  const current = goalWeek(state, goalId).sessions.filter((session) => session.done);
  return sortSessions([...past, ...current]).reverse().slice(0, limit);
}

export interface WeekTotal {
  weekStart: string;
  done: number;
  planned: number;
  byCategory: Partial<Record<GoalCategoryKey, number>>;
}

function categoryCounts(sessions: SessionView[]) {
  const byCategory: Partial<Record<GoalCategoryKey, number>> = {};
  for (const session of sessions) {
    if (session.done) byCategory[session.goal.category] = (byCategory[session.goal.category] ?? 0) + 1;
  }
  return byCategory;
}

function totalsFor(weekStart: string, sessions: SessionView[]): WeekTotal {
  return { weekStart, ...progressOf(sessions), byCategory: categoryCounts(sessions) };
}

/** This week day by day, with finished sessions split by category. */
export function dayTotals(state: StudyState) {
  return WEEK_DATES.map((date) => {
    const sessions = daySessions(state, date).filter((session) => session.draft !== "let-go");
    return { date, ...progressOf(sessions), byCategory: categoryCounts(sessions), sessions };
  });
}

/** The average of the last `recent` values against the average of the ones before them. */
export function compareRecent(values: number[], recent = 4) {
  const average = (list: number[]) => (list.length > 0 ? list.reduce((sum, value) => sum + value, 0) / list.length : 0);
  const now = average(values.slice(-recent));
  const before = average(values.slice(0, -recent));
  return { recent: now, earlier: before, change: now - before };
}

function sessionsInWeek(state: StudyState, weekStart: string) {
  if (weekStart === STUDY_WEEK_START) return plannedSessions(state);
  return Array.from({ length: 7 }, (_, day) => daySessions(state, shiftDate(weekStart, day))).flat();
}

/** Oldest first; the last entry is this week so far. */
export function weeklyTotals(state: StudyState, weeks = 12): WeekTotal[] {
  return Array.from({ length: weeks }, (_, index) => {
    const weekStart = shiftDate(STUDY_WEEK_START, (index - weeks + 1) * 7);
    return totalsFor(weekStart, sessionsInWeek(state, weekStart));
  });
}

export function weeklyXp(state: StudyState, weeks = 8) {
  return Array.from({ length: weeks }, (_, index) => {
    const weekStart = shiftDate(STUDY_WEEK_START, (index - weeks + 1) * 7);
    const xp = sessionsInWeek(state, weekStart)
      .filter((session) => session.done)
      .reduce((sum, session) => sum + EFFORT_XP[session.goal.effort], 0);
    return { weekStart, xp };
  });
}

export function goalWeeklySeries(state: StudyState, goalId: string, weeks = 12) {
  return Array.from({ length: weeks }, (_, index) => {
    const weekStart = shiftDate(STUDY_WEEK_START, (index - weeks + 1) * 7);
    const sessions = sessionsInWeek(state, weekStart).filter((session) => session.goal.id === goalId);
    return { weekStart, ...progressOf(sessions) };
  });
}

/** Finished sessions to date at the end of each week since the goal started; the last point is this week so far. */
export function goalProfile(state: StudyState, goal: StudyGoal) {
  const weeks = daysBetween(weekStartOf(goal.startedOn), STUDY_WEEK_START) / 7 + 1;
  let total = 0;
  return goalWeeklySeries(state, goal.id, weeks).map((week) => {
    total += week.done;
    return { weekStart: week.weekStart, total };
  });
}

/** Consecutive weeks on cadence, counting this week once its target is met. */
export function goalStreakWeeks(state: StudyState, goal: StudyGoal) {
  if (!goal.cadence || goal.cadence.per !== "week") return 0;
  const series = goalWeeklySeries(state, goal.id, 52);
  const current = series[series.length - 1];
  let streak = current.done >= goal.cadence.count ? 1 : 0;
  for (let index = series.length - 2; index >= 0; index -= 1) {
    const week = series[index];
    if (week.planned === 0 || week.done < Math.min(goal.cadence.count, week.planned)) break;
    streak += 1;
  }
  return streak;
}

/* Activity --------------------------------------------------------------- */

export function dailyCounts(state: StudyState) {
  const counts = new Map<string, number>();
  for (const session of PAST_SESSIONS) {
    if (session.done) counts.set(session.date, (counts.get(session.date) ?? 0) + 1);
  }
  for (const session of plannedSessions(state)) {
    if (session.done) counts.set(session.date, (counts.get(session.date) ?? 0) + 1);
  }
  return counts;
}

/** Finished sessions per goal from `from` through `to` (today by default), most first. */
export function goalCountsSince(state: StudyState, from: string, to: string = STUDY_TODAY) {
  const counts = new Map<string, number>();
  for (let date = from; date <= to; date = shiftDate(date, 1)) {
    for (const session of daySessions(state, date)) {
      if (session.done && session.draft !== "let-go") counts.set(session.goal.id, (counts.get(session.goal.id) ?? 0) + 1);
    }
  }
  return STUDY_GOALS.map((goal) => ({ goal, count: counts.get(goal.id) ?? 0 }))
    .filter((row) => row.count > 0)
    .sort((left, right) => right.count - left.count);
}

/** Month starts with any history, newest first; the first is this month. */
export function activeMonths() {
  const months: string[] = [];
  for (let month = `${STUDY_TODAY.slice(0, 7)}-01`; month >= `${FIRST_ACTIVE_DATE.slice(0, 7)}-01`; ) {
    months.push(month);
    month = `${shiftDate(month, -1).slice(0, 7)}-01`;
  }
  return months;
}

/** One calendar month of finished sessions; this month runs through today. */
export function monthSummary(state: StudyState, monthStart: string) {
  const end = monthEnd(monthStart) < STUDY_TODAY ? monthEnd(monthStart) : STUDY_TODAY;
  const counts = dailyCounts(state);
  let activeDays = 0;
  for (let date = monthStart; date <= end; date = shiftDate(date, 1)) {
    if ((counts.get(date) ?? 0) > 0) activeDays += 1;
  }
  const goals = goalCountsSince(state, monthStart, end);
  const byCategory: Partial<Record<GoalCategoryKey, number>> = {};
  for (const { goal, count } of goals) byCategory[goal.category] = (byCategory[goal.category] ?? 0) + count;
  const within = (date: string) => date >= monthStart && date <= end;
  return {
    monthStart,
    activeDays,
    goals,
    byCategory,
    done: goals.reduce((sum, row) => sum + row.count, 0),
    milestones: STUDY_GOALS.flatMap((goal) =>
      goal.milestones.filter((milestone) => milestone.done && within(milestone.date)).map((milestone) => ({ goal, milestone }))
    ),
    finished: STUDY_FINISHED_GOALS.filter((goal) => within(goal.finishedOn)),
  };
}

/** Oldest first, ending today. */
export function dailySeries(state: StudyState, days: number) {
  const counts = dailyCounts(state);
  return Array.from({ length: days }, (_, index) => {
    const date = shiftDate(STUDY_TODAY, index - days + 1);
    return { date, count: counts.get(date) ?? 0 };
  });
}

/** Days per week with at least one finished session; the last entry is this week so far. */
export function weeklyActiveDays(state: StudyState, weeks = 12) {
  const counts = dailyCounts(state);
  return Array.from({ length: weeks }, (_, index) => {
    const weekStart = shiftDate(STUDY_WEEK_START, (index - weeks + 1) * 7);
    const days = Array.from({ length: 7 }, (_, day) => shiftDate(weekStart, day)).filter(
      (date) => (counts.get(date) ?? 0) > 0
    ).length;
    return { weekStart, days };
  });
}

export interface HeatDay {
  date: string;
  count: number;
  level: 0 | 1 | 2 | 3 | 4;
  future: boolean;
}

/** Monday-first columns, oldest first; the last column is this week. */
export function heatmapWeeks(state: StudyState, weeks = 13): HeatDay[][] {
  const counts = dailyCounts(state);
  return Array.from({ length: weeks }, (_, column) => {
    const weekStart = shiftDate(STUDY_WEEK_START, (column - weeks + 1) * 7);
    return Array.from({ length: 7 }, (_, day): HeatDay => {
      const date = shiftDate(weekStart, day);
      const count = counts.get(date) ?? 0;
      return { date, count, level: Math.min(4, count) as HeatDay["level"], future: date > STUDY_TODAY };
    });
  });
}

export function gainedXp(state: StudyState) {
  return STUDY_SESSIONS.reduce((sum, seed) => {
    const xp = EFFORT_XP[goalById(seed.goalId).effort];
    const done = !state.letGo[seed.id] && (state.completed[seed.id] ?? seed.done);
    return sum + (done ? xp : 0) - (seed.done ? xp : 0);
  }, 0);
}

export function levelProgress(state: StudyState) {
  const gained = gainedXp(state);
  return {
    level: STUDY_USER.level,
    value: STUDY_USER.levelXp + gained,
    target: STUDY_USER.levelXpTarget,
    total: STUDY_USER.totalXp + gained,
  };
}

const SCORE_PER_SESSION = 2;
/** The seeded current score already counts this week's seeded completions. */
const SEEDED_WEEK_DONE = 7;

function provisionalScore(weekDone: number) {
  return STUDY_SCORE_SERIES[STUDY_SCORE_SERIES.length - 1] + SCORE_PER_SESSION * (weekDone - SEEDED_WEEK_DONE);
}

/** Weekly points, oldest first; this week's is provisional and moves with completions. */
export function scoreSeries(state: StudyState, weeks = 12) {
  return [...STUDY_SCORE_SERIES.slice(-weeks, -1), provisionalScore(weekProgress(state).done)];
}

/** This week's progress at the end of each day so far. */
export function weekByDay(state: StudyState) {
  const sessions = plannedSessions(state);
  return WEEK_DATES.filter((date) => date <= STUDY_TODAY).map((date) => ({
    date,
    done: sessions.filter((session) => session.done && session.date <= date).length,
    planned: sessions.length,
  }));
}

export function scoreByDay(state: StudyState) {
  return weekByDay(state).map((day) => ({ date: day.date, score: provisionalScore(day.done) }));
}

export function records(state: StudyState) {
  const counts = dailyCounts(state);
  let best = 0;
  let run = 0;
  for (let date = FIRST_ACTIVE_DATE; date <= STUDY_TODAY; date = shiftDate(date, 1)) {
    run = (counts.get(date) ?? 0) > 0 ? run + 1 : 0;
    best = Math.max(best, run);
  }
  let current = 0;
  const start = (counts.get(STUDY_TODAY) ?? 0) > 0 ? STUDY_TODAY : shiftDate(STUDY_TODAY, -1);
  for (let date = start; (counts.get(date) ?? 0) > 0; date = shiftDate(date, -1)) current += 1;

  const weeks = weeklyTotals(state, 40);
  const bestWeek = weeks
    .slice(0, -1)
    .filter((week) => week.planned > 0)
    .reduce((top, week) => Math.max(top, Math.round((week.done / week.planned) * 100)), 0);
  let activeWeeks = 0;
  for (let index = weeks.length - 1; index >= 0 && weeks[index].done > 0; index -= 1) activeWeeks += 1;

  return {
    bestStreakDays: best,
    currentStreakDays: current,
    bestWeekPct: bestWeek,
    activeWeeks,
    goalsFinished: STUDY_FINISHED_GOALS.length,
    level: STUDY_USER.level,
    totalXp: levelProgress(state).total,
    lifetimeSessions: PAST_SESSIONS.filter((session) => session.done).length + weekProgress(state).done,
  };
}

/* Medals ----------------------------------------------------------------- */

export function medalProgress(state: StudyState, medal: StudyMedal) {
  if (!medal.progress) return null;
  if (medal.progress.kind === "sessions") {
    return { value: goalLifetime(state, medal.progress.goalId), target: medal.progress.target };
  }
  return { value: levelProgress(state).value, target: medal.progress.target };
}

/* Community -------------------------------------------------------------- */

export const STUDY_PARTNER = STUDY_PEOPLE.find((person) => person.id === STUDY_QUEST.partnerId)!;

export function questProgress(state: StudyState) {
  const you = weekProgress(state).done;
  const partner = STUDY_PARTNER.weekDone;
  return { you, partner, total: you + partner, target: STUDY_QUEST.target, endsOn: STUDY_QUEST.endsOn };
}

export function teamProgress(state: StudyState) {
  const members = STUDY_PEOPLE.reduce((sum, person) => sum + person.weekDone, 0);
  const you = weekProgress(state).done;
  return { you, total: you + members, target: STUDY_TEAM.weekTarget };
}

export function isJoined(state: StudyState, challenge: StudyChallenge) {
  return state.joined[challenge.id] ?? challenge.joined;
}

export function challengeProgress(state: StudyState, challenge: StudyChallenge) {
  if (!isJoined(state, challenge)) return 0;
  const inRange: SessionView[] = [];
  for (let date = challenge.startsOn; date <= STUDY_TODAY; date = shiftDate(date, 1)) {
    inRange.push(...daySessions(state, date).filter((session) => session.done && session.draft !== "let-go"));
  }
  const counted = inRange.filter(
    (session) =>
      (!challenge.goalIds || challenge.goalIds.includes(session.goal.id)) &&
      (!challenge.category || session.goal.category === challenge.category)
  );
  switch (challenge.metric) {
    case "distinct_active_days":
      return new Set(counted.map((session) => session.date)).size;
    case "completions_count":
      return counted.length;
    case "category_xp":
    case "total_xp":
      return counted.reduce((sum, session) => sum + EFFORT_XP[session.goal.effort], 0);
    default:
      return 0;
  }
}

export function challenges(state: StudyState) {
  return STUDY_CHALLENGES.map((challenge) => ({
    ...challenge,
    joined: isJoined(state, challenge),
    progress: challengeProgress(state, challenge),
    daysLeft: daysBetween(STUDY_TODAY, challenge.endsOn),
  }));
}

export function seasonStandings(state: StudyState) {
  const rows = [
    ...STUDY_SEASON.rows,
    { id: "you", name: "You", value: STUDY_SEASON.youBaseXp + gainedXp(state) },
  ].sort((left, right) => right.value - left.value);
  return rows.map((row, index) => ({ ...row, rank: index + 1 }));
}

export function kudosCount(state: StudyState, moment: StudyMoment) {
  return moment.kudos + (state.kudos[moment.id] ? 1 : 0);
}

/* Check-in --------------------------------------------------------------- */

export function checkInRecap(state: StudyState) {
  const sessions: SessionView[] = [];
  for (let date: string = CHECK_IN_RANGE.from; date <= CHECK_IN_RANGE.to; date = shiftDate(date, 1)) {
    sessions.push(
      ...STUDY_SESSIONS.filter((seed) => seed.date === date && !state.letGo[seed.id]).map(
        (seed) => weekSessions(state).find((session) => session.id === seed.id)!
      )
    );
  }
  return { ...progressOf(sessions), sessions };
}

/* Reducer ---------------------------------------------------------------- */

function without<T>(record: Record<string, T>, key: string) {
  const next = { ...record };
  delete next[key];
  return next;
}

export function studyReducer(state: StudyState, action: StudyAction): StudyState {
  switch (action.type) {
    case "toggle-complete":
      return { ...state, completed: { ...state.completed, [action.id]: !isSessionDone(state, action.id) } };
    case "stage-move":
      return { ...state, draft: { ...state.draft, [action.id]: action.placement } };
    case "stage-let-go":
      return { ...state, draft: { ...state.draft, [action.id]: "let-go" } };
    case "unstage":
      return { ...state, draft: without(state.draft, action.id) };
    case "save": {
      const placements = { ...state.placements };
      const letGo = { ...state.letGo };
      for (const [id, change] of Object.entries(state.draft)) {
        if (change === "let-go") letGo[id] = true;
        else placements[id] = change;
      }
      return { ...state, placements, letGo, draft: {} };
    }
    case "discard":
      return { ...state, draft: {} };
    case "toggle-kudos":
      return {
        ...state,
        kudos: state.kudos[action.id] ? without(state.kudos, action.id) : { ...state.kudos, [action.id]: true },
      };
    case "toggle-join": {
      const challenge = STUDY_CHALLENGES.find((item) => item.id === action.id);
      if (!challenge) return state;
      return { ...state, joined: { ...state.joined, [action.id]: !isJoined(state, challenge) } };
    }
    case "cheer":
      return { ...state, cheered: { ...state.cheered, [action.id]: true } };
    case "toggle-pin":
      return { ...state, pinned: { ...state.pinned, [action.id]: !isPinned(state, goalById(action.id)) } };
    case "check-in":
      return { ...state, checkIn: action.value };
  }
}
