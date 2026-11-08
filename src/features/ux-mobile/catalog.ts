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
  {
    slug: "record",
    number: "03",
    name: "Record",
    inspiredBy: "Strava",
    idea: "Do it, then see it land in your story.",
    chrome: "Tab bar with a center Log",
    nesting: "Full-screen log flow; chart → week → session",
    tabs: {
      calendar:
        "A week summary line, today's sessions, the review card, then coming up. The center Log opens a full-screen flow: pick today's session, an optional timer, hold to finish, then a summary with Share to Community off by default.",
      goals: "Goal cards with three stats and mini weekly bars that push goal detail with weekly splits and best efforts.",
      growth:
        "Progress as weekly bars with range chips: tap a bar to list that week, tap a session for its detail. Then the weekly-streak calendar and a trophy case.",
      social: "A feed of partner and team activity with kudos, and challenges as a segment. The feed lives here, never on Agenda.",
    },
    tryThis: [
      "Tap the center Log, pick Tempo run, start the timer, then hold to finish.",
      "On the summary, Share to Community starts off; Done saves it to your log only.",
      "On Growth, switch to 6M, tap this week's bar, then Tuesday's Strength.",
      "On Community, give Maya's yoga kudos.",
    ],
    risk: "Feeds grow. Cap it to people you chose and the last seven days.",
    scores: { firstViewport: 4, planning: 2, glance: 3, engagement: 3, discoverability: 5, build: 4, locks: 3 },
  },
  {
    slug: "shelves",
    number: "04",
    name: "Shelves",
    inspiredBy: "Spotify",
    idea: "Resume first; the next session always in reach.",
    chrome: "Tab bar + Now bar accessory",
    nesting: "Now bar → Now view; library pins; recap stories",
    tabs: {
      calendar:
        "A greeting, category chips, a 2 × 3 grid of goals to jump back into, then shelves for Today, This week, Coach suggestions and Maya's week. The Now bar docks the next session above the tab bar on every tab and opens a full Now view with this week's progress, a coach tip and the queue.",
      goals:
        "A Library with Goals, Tasks and Finished chips, a sort, a grid or list, and up to four pins (long-press). A goal page reads like a playlist: art, one big hold control, sessions as tracks.",
      growth: "A “Your week” story you tap through, ending on a share card; your top goals this month and a month heatmap you can tap.",
      social: "A Blend with Maya: the days you both showed up, your shared quest and a cheer. Friend activity below.",
    },
    tryThis: [
      "Hold the control on the Now bar to complete Tempo run; the bar moves on to Launch notes.",
      "Tap the Now bar to expand it, then pick a session from Up next.",
      "On Goals, long-press Call Grandma and pin it; it moves up with the other pins.",
      "On Growth, tap Your week and tap through the story to the share card.",
    ],
    risk: "The Now bar costs 64 pt of every screen. It must earn that by being the fastest completion path.",
    scores: { firstViewport: 5, planning: 2, glance: 4, engagement: 4, discoverability: 4, build: 4, locks: 4 },
  },
  {
    slug: "terrain",
    number: "05",
    name: "Terrain",
    inspiredBy: "AllTrails, Maps",
    idea: "The month is a canvas; the sheet moves you through it.",
    chrome: "Floating title + persistent sheet",
    nesting: "Canvas tap retargets the sheet; trail profile scrub",
    tabs: {
      calendar:
        "The month fills the screen as day cells with category dots. A persistent sheet floats over it: the peek says “Thursday · 3 left”, half shows the day, full adds the week. Tap a day to retarget the sheet. Strength's Tuesday is amber, and the sheet offers day chips to move it, staged until Save.",
      goals:
        "Goals as trails with effort chips and a cumulative profile of sessions to date. The trail page scrubs the profile, with passed milestones marked on it and waypoints ahead.",
      growth: "The heatmap is the canvas. Tap a day and the sheet shows what happened, as a record with no actions.",
      social: "The crew's week as a board, one row per person. The sheet holds challenges and the leaderboard.",
    },
    tryThis: [
      "Tap Tuesday the 20th; the sheet retargets. Move Strength to Sunday and the Save bar appears.",
      "Drag the sheet up to see the week, then tap Saturday.",
      "On Goals, open Tempo run's trail and drag across its profile.",
      "On Growth, tap a day in the heatmap.",
    ],
    risk: "The AllTrails complaint: a sheet that hides the map. The peek must be small and say something.",
    scores: { firstViewport: 4, planning: 5, glance: 4, engagement: 5, discoverability: 3, build: 3, locks: 5 },
  },
  {
    slug: "itinerary",
    number: "06",
    name: "Itinerary",
    inspiredBy: "Airbnb",
    idea: "Your week as a trip: now, next, later.",
    chrome: "Tab bar + search pill",
    nesting: "Pill → full-screen creation flow; card → detail with bottom bar",
    tabs: {
      calendar:
        "A “Happening now” hero (Tempo run in 20 minutes, hold to check in), then Today, Tomorrow and This weekend as time-ordered cards. A card pushes its detail page with the action in a sticky bottom bar. A compact toggle turns the cards into rows. The “Plan something” pill opens a full-screen creation flow: what, how often, until when, then review the card.",
      goals:
        "Category tabs with icons over listing-style goal cards. Swipe a card's faces (cover, this week, next up) and tap the heart to pin. A goal page keeps “Complete next” in its bottom bar.",
      growth: "Your journey as month cards you can open into a recap, and finished goals as passport stamps.",
      social: "Messages with Maya, the crew and challenge updates. Threads carry inline cards you can cheer or join.",
    },
    tryThis: [
      "Hold the Happening now control to check in to Tempo run; Launch notes becomes up next.",
      "Tap Plan something and go through what, how often and until when to the review card.",
      "Tap a card under Today; its page keeps the hold control in the bottom bar. Then try the compact view.",
      "On Goals, tap the dots on Tempo run to see its faces, then tap the heart on Call Grandma.",
    ],
    risk: "Rich cards are tall. A busy day needs the compact mode.",
    scores: { firstViewport: 5, planning: 3, glance: 4, engagement: 4, discoverability: 4, build: 4, locks: 3 },
  },
  {
    slug: "bento",
    number: "07",
    name: "Bento",
    inspiredBy: "Apple Fitness, Health",
    idea: "A summary of tiles, each opening its own story.",
    chrome: "Large title + edit mode",
    nesting: "Tile zooms into detail; long-press menus",
    tabs: {
      calendar:
        "A tile summary: Today's ring (2 × 2), Next up with the hold control and This week's bars (2 × 1), then Review, Coach, Maya and Check-in (1 × 1). Each tile opens its detail, and today's sessions stay a plain list inside the Today detail. Long-press a tile to move or hide it; Edit wobbles the tiles, adds remove badges and a gallery of tiles to add.",
      goals:
        "Goal tiles with this week's ring and an eight-week sparkline. A tile opens weekly bars you can tap, then the week, milestones and the plan.",
      growth:
        "Trends as sentences (the last four full weeks against the eight before them), each opening its weeks. Awards with progress, and records.",
      social:
        "Sharing tiles, one per person with their week ring. The crew tile is information only; the challenge tile opens your challenges.",
    },
    tryThis: [
      "Tap the Today tile and hold Tempo run's control; back on Summary, the ring and Next up have moved on.",
      "Long-press the Coach tile and move it up; long-press Maya's tile and hide it.",
      "Tap Edit, remove Check-in, then add Level from the gallery.",
      "On Growth, tap Sessions a week to see the weeks behind the sentence.",
    ],
    risk: "Cards as the default atom. Tiles are for different kinds of things; today's sessions stay a list inside the Today detail.",
    scores: { firstViewport: 3, planning: 2, glance: 5, engagement: 4, discoverability: 3, build: 3, locks: 3 },
  },
  {
    slug: "deck",
    number: "08",
    name: "Deck",
    inspiredBy: "Stories, Tinder",
    idea: "One card at a time, a gesture per decision.",
    chrome: "Tab bar + progress row",
    nesting: "Swipe deck; flip cards; story viewer",
    tabs: {
      calendar:
        "Today's open sessions as a deck. Swipe right to complete, left for “not now” (back of the deck, no change to the plan), or use the buttons under it: Not now, Move and the hold control. A progress row keeps the day's shape in view and a list toggle shows it as rows. Strength's review arrives as the last card; an empty deck says “Day cleared” with tomorrow's first session.",
      goals:
        "A vertical pager of full-bleed goal covers, one per screen. Tap a cover to turn it over for the facts (next, this week, weeks on cadence, all time) and open the goal.",
      growth:
        "Story rings for This week, October, Records and Medals open a story viewer with tap zones and a progress row; each slide moves on by itself unless you reduce motion. Weekly bars, records and medals below.",
      social: "Your people's moments as a deck: swipe right to cheer, left to move on. Your people and challenges below.",
    },
    tryThis: [
      "Swipe the Tempo run card right, or hold the control under the deck; the progress row fills a segment.",
      "Send Launch notes to the back with Not now, then clear the deck down to Strength's review card.",
      "On Goals, tap a cover to turn it over, then open the goal.",
      "On Growth, tap This week and let the story run into October.",
    ],
    risk: "It hides the shape of the day. Keep a progress row and a list toggle.",
    scores: { firstViewport: 5, planning: 1, glance: 2, engagement: 3, discoverability: 2, build: 3, locks: 2 },
  },
  {
    slug: "timeline",
    number: "09",
    name: "Timeline",
    inspiredBy: "Structured, Fantastical, Things",
    idea: "Time is the layout; drag to plan, pull to zoom out.",
    chrome: "Collapsing title + week strip",
    nesting: "Week strip → month; drag blocks into a draft",
    tabs: {
      calendar:
        "The day as a time rail under a week strip, with a now line. Drag a block by its grip (or use the arrow keys) and it snaps to 15 minutes and waits for the Save bar. Pull the strip down for the month, swipe it sideways for the next week. Strength's review and anytime sessions wait in a Needs a time tray above the rail.",
      goals:
        "Goals in areas, the way Things groups projects, each with a progress pie for the week. Swipe a row right to complete its next session, left to move it, or hold it for the same menu. A goal page reads in time order: this week, a milestones line with today marked, then the plan.",
      growth:
        "One zoomable calendar: twelve heat months for the year, a month as a heat calendar, and a day with what got done. Tapping goes in; the Year, Month and Day control comes back out. Records below.",
      social:
        "Your day and Maya's side by side on one clock, with one cheer. Your crew and challenges below.",
    },
    tryThis: [
      "Drag Tempo run's block down by its grip (or focus it and press the down arrow); it snaps to 7:45 and the Save bar counts one change.",
      "Review Strength from the tray, choose today at 6:00 PM, and watch it land on the rail before you save.",
      "Pick Saturday in the week strip and give Call Grandma a time.",
      "On Growth, tap a month in the year, then a day in the month.",
    ],
    risk: "Drag precision on small screens. Snap to 15 minutes and offer Move.",
    scores: { firstViewport: 4, planning: 5, glance: 4, engagement: 5, discoverability: 4, build: 3, locks: 5 },
  },
  {
    slug: "wallet",
    number: "10",
    name: "Wallet",
    inspiredBy: "Apple Wallet, Apple Card",
    idea: "Goals are cards you carry; tap one and it comes forward.",
    chrome: "Tab bar",
    nesting: "Card stack expands; pass stubs; category-stacked bars",
    tabs: {
      calendar:
        "The next session as a boarding pass: a big start time, the fields that matter, and a perforated stub with the hold control. The rest of today waits as a stacked group that fans out on tap. Strength waits as a Rebook pass; a new time stages for the Save bar.",
      goals:
        "A stack of goal cards in category colors. Tap one and it comes forward with its back (this week, recent sessions, the plan) while the others tuck into a pile at the bottom. A list toggle covers many goals.",
      growth:
        "Apple Card's weekly activity for goals: bars stacked by category, tap a day for its breakdown. XP as rewards, and each month as a statement you can open.",
      social:
        "The quest you share with Maya as one card with a Cheer stub, the crew card with everyone's week, and challenges as event passes you can join.",
    },
    tryThis: [
      "Hold the stub on the Tempo run pass; Launch notes takes its place.",
      "Tap Rest of today to fan the stack out, then complete a pass in place.",
      "Rebook Strength for Saturday and save it from the bar.",
      "On Goals, tap a card to bring it forward, then tap the pile to put it back.",
    ],
    risk: "A stack hides all but one card. Keep a list toggle for many goals.",
    scores: { firstViewport: 4, planning: 2, glance: 4, engagement: 4, discoverability: 3, build: 3, locks: 4 },
  },
];
