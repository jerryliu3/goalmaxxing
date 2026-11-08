import type { AppTab } from "@/components/navigation/tabs";

export interface MobileConceptScores {
  firstViewport: number;
  planning: number;
  glance: number;
  engagement: number;
  discoverability: number;
  build: number;
  locks: number;
}

/** Plain data for the index and route metadata; components live in the registry. */
export interface MobileConceptMeta {
  slug: string;
  number: string;
  name: string;
  inspiredBy: string;
  idea: string;
  chrome: string;
  nesting: string;
  tabs: Record<AppTab["key"], string>;
  tryThis: string[];
  risk: string;
  scores: MobileConceptScores;
}

export const SCORE_LABELS: Record<keyof MobileConceptScores, string> = {
  firstViewport: "Job in first viewport",
  planning: "Planning power",
  glance: "Glanceability",
  engagement: "Healthy engagement",
  discoverability: "Discoverability",
  build: "Build in Expo",
  locks: "Fits current locks",
};

export const MOBILE_CONCEPTS: MobileConceptMeta[] = [
  {
    slug: "path",
    number: "01",
    name: "Path",
    inspiredBy: "Duolingo",
    idea: "The week is a path with one glowing next step.",
    chrome: "Tab bar + status chips that open in place",
    nesting: "Node popover; goal guidebook push",
    tabs: {
      calendar:
        "A winding path of the week's sessions in day bands. The next open session is large with a bobbing “Next” bubble; tapping any node opens a card with the hold control. Strength's missed Tuesday is an amber detour you can reroute, staged until Save. A trophy node ends the week.",
      goals:
        "Each goal is a unit band with its cadence and this week's dots. “Guidebook” pushes milestones as nodes on a rope, a coach tip and the plan.",
      growth:
        "Level progress, a weekly-streak calendar, four records, achievements with tiered progress bars, and weekly XP bars you can tap.",
      social:
        "A friends quest with Maya (a two-color bar, preset nudges), the season leaderboard one tap deeper, and challenges.",
    },
    tryThis: [
      "Tap the bobbing Tempo run node, then hold its control to complete it.",
      "Tap the amber Detour node and reroute Strength to Sunday; the Save bar appears.",
      "Tap the streak, level and “left” chips to open their panels in place.",
      "On Goals, open Tempo run's guidebook; switch tabs and come back to find it still open.",
    ],
    risk: "Linear paths fight reordering. The path must show order without locking it.",
    scores: { firstViewport: 4, planning: 2, glance: 3, engagement: 3, discoverability: 5, build: 3, locks: 2 },
  },
  {
    slug: "dials",
    number: "02",
    name: "Dials",
    inspiredBy: "Whoop",
    idea: "Three trusted numbers, each a door.",
    chrome: "Tab bar with a center + action",
    nesting: "Dial → deep dive push; editable dashboard",
    tabs: {
      calendar:
        "Three dials: Today (1 of 4), Week (7 of 17) and Goal score (412, +16), each a door to a deep dive with an explanation, what moved it, and a W / M / 6M trend you can scrub. Under them: Next up with the hold control, the rest of today, the review row and an editable dashboard.",
      goals: "Goals as metric rows (cadence, pips, an eight-week sparkline) that push a goal deep dive with weekly bars against the target line.",
      growth: "Trend tiles, each a sentence plus a mini chart, pushing a full chart. Level and records below.",
      social: "The team as a row of member rings, the team target, challenges and the leaderboard.",
    },
    tryThis: [
      "Tap the Week dial, switch its trend between W, M and 6M, and drag across the chart.",
      "Hold the Next up control to complete Tempo run; all three dials move.",
      "Tap Edit beside Dashboard and switch on Level; it joins the cards.",
      "Tap the center + for Log a session, New goal, Check in and Ask coach.",
    ],
    risk: "This is Direction C's shape. It only works if the dials stay compact and the next action stays in the first viewport.",
    scores: { firstViewport: 3, planning: 2, glance: 5, engagement: 4, discoverability: 4, build: 4, locks: 3 },
  },
];
