import type { GoalCategoryKey } from "@cadence/shared/brand";
import type { ChallengeMetric } from "@/features/social/types";

export const STUDY_TODAY = "2026-10-22";
export const STUDY_NOW = "07:10";
export const STUDY_WEEK_START = "2026-10-19";
export const STUDY_USER = {
  name: "Alex Lee",
  firstName: "Alex",
  handle: "alexlee",
  initials: "AL",
  level: 14,
  levelXp: 2340,
  levelXpTarget: 2800,
  totalXp: 18460,
} as const;

export type Effort = "easy" | "medium" | "hard";

export interface StudyMilestone {
  id: string;
  label: string;
  date: string;
  done: boolean;
}

export interface StudyGoal {
  id: string;
  title: string;
  kind: "goal" | "task";
  category: GoalCategoryKey;
  cadence: { count: number; per: "week" | "month" } | null;
  /** Weekdays the plan places sessions on, 0 = Monday. */
  days: number[];
  startedOn: string;
  until: string | null;
  time: string | null;
  effort: Effort;
  planned: number | null;
  milestones: StudyMilestone[];
  /** Completed sessions per week for the 12 weeks before this one, oldest first. */
  history: number[];
  note: string;
  reward: string | null;
  pinned: boolean;
}

export interface StudySessionSeed {
  id: string;
  goalId: string;
  date: string;
  time: string | null;
  done: boolean;
}

export const STUDY_GOALS: StudyGoal[] = [
  {
    id: "tempo",
    title: "Tempo run",
    kind: "goal",
    category: "health",
    cadence: { count: 3, per: "week" },
    days: [0, 3, 5],
    startedOn: "2026-07-27",
    until: "2026-12-31",
    time: "07:30",
    effort: "hard",
    planned: 69,
    milestones: [
      { id: "tempo-10k", label: "10K under 50", date: "2026-09-12", done: true },
      { id: "tempo-half", label: "Half marathon", date: "2026-11-29", done: false },
      { id: "tempo-finish", label: "Season done", date: "2026-12-31", done: false },
    ],
    history: [2, 3, 3, 2, 3, 3, 1, 3, 3, 3, 3, 3],
    note: "Easy first mile, then hold 5:10 per km.",
    reward: "New trail shoes",
    pinned: true,
  },
  {
    id: "deep",
    title: "Deep work",
    kind: "goal",
    category: "career",
    cadence: { count: 5, per: "week" },
    days: [0, 1, 2, 3, 4],
    startedOn: "2026-02-02",
    until: null,
    time: "06:30",
    effort: "medium",
    planned: null,
    milestones: [
      { id: "deep-100", label: "100 sessions", date: "2026-06-26", done: true },
      { id: "deep-200", label: "200 sessions", date: "2026-11-13", done: false },
    ],
    history: [4, 5, 5, 4, 5, 3, 5, 5, 5, 5, 5, 5],
    note: "Phone in the other room. One problem per sitting.",
    reward: null,
    pinned: true,
  },
  {
    id: "read",
    title: "Read",
    kind: "goal",
    category: "personal",
    cadence: { count: 4, per: "week" },
    days: [0, 1, 3, 6],
    startedOn: "2026-03-02",
    until: "2026-12-31",
    time: "21:30",
    effort: "easy",
    planned: 176,
    milestones: [
      { id: "read-12", label: "12 books", date: "2026-08-30", done: true },
      { id: "read-20", label: "20 books", date: "2026-12-20", done: false },
    ],
    history: [3, 4, 2, 4, 4, 3, 4, 2, 3, 4, 4, 4],
    note: "Twenty pages before bed.",
    reward: "A first edition",
    pinned: false,
  },
  {
    id: "strength",
    title: "Strength",
    kind: "goal",
    category: "health",
    cadence: { count: 2, per: "week" },
    days: [1, 4],
    startedOn: "2026-07-06",
    until: "2026-12-31",
    time: "18:00",
    effort: "hard",
    planned: 52,
    milestones: [
      { id: "strength-bw", label: "Bodyweight squat", date: "2026-11-15", done: false },
    ],
    history: [2, 2, 1, 2, 2, 2, 0, 2, 1, 2, 2, 2],
    note: "Full body: squat, press, row.",
    reward: null,
    pinned: false,
  },
  {
    id: "call",
    title: "Call Grandma",
    kind: "goal",
    category: "relationships",
    cadence: { count: 1, per: "week" },
    days: [5],
    startedOn: "2026-04-04",
    until: null,
    time: null,
    effort: "easy",
    planned: null,
    milestones: [],
    history: [1, 1, 1, 0, 1, 1, 1, 1, 1, 1, 1, 1],
    note: "Saturday afternoons work best.",
    reward: null,
    pinned: false,
  },
  {
    id: "reset",
    title: "Weekly reset",
    kind: "goal",
    category: "personal",
    cadence: { count: 1, per: "week" },
    days: [6],
    startedOn: "2026-05-03",
    until: null,
    time: null,
    effort: "easy",
    planned: null,
    milestones: [],
    history: [1, 1, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1],
    note: "Inbox to zero, then plan next week.",
    reward: null,
    pinned: false,
  },
  {
    id: "budget",
    title: "Budget review",
    kind: "goal",
    category: "finance",
    cadence: { count: 1, per: "month" },
    days: [4],
    startedOn: "2026-01-30",
    until: null,
    time: null,
    effort: "medium",
    planned: null,
    milestones: [],
    history: [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0],
    note: "Last Friday of the month.",
    reward: null,
    pinned: false,
  },
  {
    id: "launch",
    title: "Launch notes",
    kind: "task",
    category: "career",
    cadence: null,
    days: [],
    startedOn: "2026-10-20",
    until: "2026-10-22",
    time: "11:00",
    effort: "medium",
    planned: 1,
    milestones: [],
    history: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    note: "Release notes for Friday's launch.",
    reward: null,
    pinned: false,
  },
];

export const STUDY_SESSIONS: StudySessionSeed[] = [
  { id: "deep-mon", goalId: "deep", date: "2026-10-19", time: "06:30", done: true },
  { id: "tempo-mon", goalId: "tempo", date: "2026-10-19", time: "07:30", done: true },
  { id: "read-mon", goalId: "read", date: "2026-10-19", time: "21:30", done: true },
  { id: "deep-tue", goalId: "deep", date: "2026-10-20", time: "06:30", done: true },
  { id: "strength-tue", goalId: "strength", date: "2026-10-20", time: "18:00", done: false },
  { id: "read-tue", goalId: "read", date: "2026-10-20", time: "21:30", done: true },
  { id: "deep-wed", goalId: "deep", date: "2026-10-21", time: "06:30", done: true },
  { id: "deep-thu", goalId: "deep", date: "2026-10-22", time: "06:30", done: true },
  { id: "tempo-thu", goalId: "tempo", date: "2026-10-22", time: "07:30", done: false },
  { id: "launch-thu", goalId: "launch", date: "2026-10-22", time: "11:00", done: false },
  { id: "read-thu", goalId: "read", date: "2026-10-22", time: "21:30", done: false },
  { id: "deep-fri", goalId: "deep", date: "2026-10-23", time: "06:30", done: false },
  { id: "strength-fri", goalId: "strength", date: "2026-10-23", time: "18:00", done: false },
  { id: "tempo-sat", goalId: "tempo", date: "2026-10-24", time: "08:00", done: false },
  { id: "call-sat", goalId: "call", date: "2026-10-24", time: null, done: false },
  { id: "reset-sun", goalId: "reset", date: "2026-10-25", time: null, done: false },
  { id: "read-sun", goalId: "read", date: "2026-10-25", time: "21:30", done: false },
];

/** Recovery suggestions for slipped sessions, best first. */
export const STUDY_RECOVERY_OPTIONS: Record<string, { date: string; time: string | null }[]> = {
  "strength-tue": [
    { date: "2026-10-25", time: "10:00" },
    { date: "2026-10-24", time: "10:00" },
    { date: "2026-10-22", time: "18:00" },
  ],
};

/** Goal score for the last 25 weeks, then this week as seeded (412, +16 on last week). */
export const STUDY_SCORE_SERIES = [
  262, 268, 271, 279, 276, 284, 290, 297, 295, 301, 306, 304, 311, 315, 318, 326, 331, 329, 340, 352, 361, 358, 370,
  384, 396, 412,
];

export interface StudyFinishedGoal {
  id: string;
  title: string;
  category: GoalCategoryKey;
  finishedOn: string;
  weeks: number;
  sessions: number;
}

export const STUDY_FINISHED_GOALS: StudyFinishedGoal[] = [
  { id: "c25k", title: "Couch to 5K", category: "health", finishedOn: "2026-03-28", weeks: 9, sessions: 27 },
  { id: "meditate", title: "Meditate 30 days", category: "personal", finishedOn: "2026-02-14", weeks: 5, sessions: 30 },
  { id: "portfolio", title: "Ship portfolio site", category: "career", finishedOn: "2026-04-19", weeks: 6, sessions: 18 },
  { id: "cook", title: "Cook 10 new meals", category: "personal", finishedOn: "2026-05-31", weeks: 8, sessions: 10 },
  { id: "books12", title: "Read 12 books", category: "personal", finishedOn: "2026-08-30", weeks: 26, sessions: 98 },
  { id: "card", title: "Pay off the card", category: "finance", finishedOn: "2026-08-07", weeks: 30, sessions: 7 },
];

export type StudyMedalProgress =
  | { kind: "sessions"; goalId: string; target: number }
  | { kind: "level-xp"; target: number };

export interface StudyMedal {
  id: string;
  label: string;
  detail: string;
  category: GoalCategoryKey | null;
  earnedOn: string | null;
  progress: StudyMedalProgress | null;
}

export const STUDY_MEDALS: StudyMedal[] = [
  { id: "level-14", label: "Level 14", detail: "18,460 XP", category: null, earnedOn: "2026-10-09", progress: null },
  { id: "tempo-10k", label: "10K under 50", detail: "Tempo run milestone", category: "health", earnedOn: "2026-09-12", progress: null },
  { id: "books12", label: "Read 12 books", detail: "Goal finished", category: "personal", earnedOn: "2026-08-30", progress: null },
  { id: "half", label: "Half marathon", detail: "45 runs before Nov 29", category: "health", earnedOn: null, progress: { kind: "sessions", goalId: "tempo", target: 45 } },
  { id: "deep-200", label: "200 deep sessions", detail: "Deep work", category: "career", earnedOn: null, progress: { kind: "sessions", goalId: "deep", target: 200 } },
  { id: "level-15", label: "Level 15", detail: "Next level", category: null, earnedOn: null, progress: { kind: "level-xp", target: 2800 } },
];

export interface StudyPerson {
  id: string;
  name: string;
  initials: string;
  relation: "partner" | "team";
  category: GoalCategoryKey;
  weekDone: number;
  weekPlanned: number;
  streakWeeks: number;
  today: { title: string; done: boolean; time: string | null }[];
  activeDays: boolean[];
}

export const STUDY_PEOPLE: StudyPerson[] = [
  {
    id: "maya",
    name: "Maya",
    initials: "MA",
    relation: "partner",
    category: "relationships",
    weekDone: 9,
    weekPlanned: 12,
    streakWeeks: 12,
    today: [
      { title: "Yoga", done: true, time: "06:45" },
      { title: "Spanish", done: false, time: "12:30" },
      { title: "Morning run", done: false, time: "18:30" },
    ],
    activeDays: [true, true, false, true, false, false, false],
  },
  {
    id: "jordan",
    name: "Jordan",
    initials: "JO",
    relation: "team",
    category: "career",
    weekDone: 11,
    weekPlanned: 14,
    streakWeeks: 20,
    today: [{ title: "Sketching", done: true, time: "07:00" }],
    activeDays: [true, true, true, true, false, false, false],
  },
  {
    id: "priya",
    name: "Priya",
    initials: "PR",
    relation: "team",
    category: "personal",
    weekDone: 8,
    weekPlanned: 10,
    streakWeeks: 6,
    today: [{ title: "Spanish", done: false, time: "20:00" }],
    activeDays: [true, false, true, true, false, false, false],
  },
  {
    id: "sam",
    name: "Sam",
    initials: "SA",
    relation: "team",
    category: "finance",
    weekDone: 4,
    weekPlanned: 9,
    streakWeeks: 2,
    today: [],
    activeDays: [false, true, false, false, false, false, false],
  },
];

export const STUDY_TEAM = {
  id: "sunrise",
  name: "Sunrise Crew",
  weekTarget: 60,
} as const;

export const STUDY_QUEST = {
  id: "duo-quest",
  partnerId: "maya",
  title: "Finish 20 sessions together",
  target: 20,
  endsOn: "2026-10-25",
  nudges: ["Morning run tomorrow?", "You've got this!", "Halfway there 🎉"],
} as const;

export interface StudyChallenge {
  id: string;
  title: string;
  metric: ChallengeMetric;
  trackKey: string | null;
  category: GoalCategoryKey | null;
  goalIds: string[] | null;
  target: number;
  startsOn: string;
  endsOn: string;
  participants: number;
  joined: boolean;
}

export const STUDY_CHALLENGES: StudyChallenge[] = [
  {
    id: "october",
    title: "October consistency",
    metric: "distinct_active_days",
    trackKey: null,
    category: null,
    goalIds: null,
    target: 25,
    startsOn: "2026-10-01",
    endsOn: "2026-10-31",
    participants: 1240,
    joined: true,
  },
  {
    id: "run12",
    title: "Run 12 times",
    metric: "completions_count",
    trackKey: null,
    category: null,
    goalIds: ["tempo"],
    target: 12,
    startsOn: "2026-10-01",
    endsOn: "2026-11-15",
    participants: 312,
    joined: true,
  },
  {
    id: "deep-sprint",
    title: "Deep work sprint",
    metric: "category_xp",
    trackKey: "Career",
    category: "career",
    goalIds: null,
    target: 1500,
    startsOn: "2026-10-22",
    endsOn: "2026-11-30",
    participants: 88,
    joined: false,
  },
];

/** Season XP for everyone else; yours is computed from your sessions. */
export const STUDY_SEASON = {
  title: "Fall season",
  metric: "total_xp" as ChallengeMetric,
  endsOn: "2026-11-30",
  youBaseXp: 2210,
  rows: [
    { id: "priya", name: "Priya", value: 2940 },
    { id: "jordan", name: "Jordan", value: 2610 },
    { id: "maya", name: "Maya", value: 2480 },
    { id: "sam", name: "Sam", value: 1980 },
    { id: "lee", name: "Lee", value: 1720 },
    { id: "ana", name: "Ana", value: 1550 },
    { id: "kai", name: "Kai", value: 1210 },
  ],
};

export interface StudyMoment {
  id: string;
  personId: string;
  kind: "session" | "finish" | "streak" | "join";
  title: string;
  detail: string;
  ago: string;
  kudos: number;
}

export const STUDY_MOMENTS: StudyMoment[] = [
  { id: "m-maya-yoga", personId: "maya", kind: "session", title: "Yoga", detail: "3 of 4 this week", ago: "32 min", kudos: 4 },
  { id: "m-jordan-finish", personId: "jordan", kind: "finish", title: "Ship the zine", detail: "Finished a goal · 16 weeks", ago: "Yesterday", kudos: 12 },
  { id: "m-priya-streak", personId: "priya", kind: "streak", title: "Spanish", detail: "6 weeks on cadence", ago: "Yesterday", kudos: 7 },
  { id: "m-sam-join", personId: "sam", kind: "join", title: "October consistency", detail: "Joined a challenge", ago: "2 days", kudos: 2 },
];

export const STUDY_THREADS = [
  {
    id: "maya",
    title: "Maya",
    kind: "partner" as const,
    last: "Saturday long run? I'll bring the coffee.",
    time: "8:02 PM",
    unread: 1,
    messages: [
      { id: "t1", from: "maya", text: "Nice tempo Monday 💨", time: "Mon" },
      { id: "t2", from: "you", text: "Legs were dead after 4K, but I held it.", time: "Mon" },
      { id: "t3", from: "maya", text: "Saturday long run? I'll bring the coffee.", time: "8:02 PM" },
    ],
  },
  {
    id: "sunrise",
    title: "Sunrise Crew",
    kind: "team" as const,
    last: "Jordan: 39 of 60 — strong Thursday everyone",
    time: "6:58 AM",
    unread: 3,
    messages: [
      { id: "s1", from: "priya", text: "Spanish streak at 6 weeks!", time: "Wed" },
      { id: "s2", from: "jordan", text: "39 of 60 — strong Thursday everyone", time: "6:58 AM" },
    ],
  },
  {
    id: "challenges",
    title: "Challenge updates",
    kind: "system" as const,
    last: "October consistency: 9 days left",
    time: "Yesterday",
    unread: 0,
    messages: [{ id: "c1", from: "system", text: "October consistency: 9 days left", time: "Yesterday" }],
  },
];
