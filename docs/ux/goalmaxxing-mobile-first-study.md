# Goalmaxxing mobile-first study

Status: exploratory study, not a product lock. Coded concepts live at
`/ux/mobile` (index) and `/ux/mobile/[slug]` (phone-frame viewer), gated by UX
lab access. Nothing here changes production `AppShell`, tabs, or planner
chrome.

## Why this study exists

Cadence has been designed on a wide canvas first and then fitted to a phone.
The fitting works — there is a bottom tab bar, a blurred sticky header, and
sheets — but the structure underneath is still a web page: long vertical
stacks of sections, side-by-side lanes that collapse into columns, dialogs
that look like sheets, and hover or mouse-drag interactions with a touch
fallback. Native apps that people open every day are organized differently.
They nest: a glanceable tile opens a sheet, the sheet opens a page, the page
opens a detail, and every level has its own right-sized chart and one obvious
thing to do.

This study asks what "truly mobile-forward" would mean for each Cadence tab
(Agenda, Goals, Growth, Community, plus the avatar), with a focus on how goal
cards, metrics, and social/team features fit together. It ends in ten coded
concepts and a recommended hybrid.

## 1. Diagnosis: where Cadence is web-first today

Evidence from the current codebase (paths relative to `apps/cadence`):

| Pattern | Where | Why it reads as web-first |
| --- | --- | --- |
| Sheet is a styled dialog | `src/components/ui/bottom-sheet.tsx` (`BOTTOM_SHEET_FRAME_CLASS` on Radix `DialogContent`) | No detents, no drag to resize, no drag to dismiss, no grabber behavior. On `md` it becomes a centered card. HIG: "Include a grabber in a resizable sheet… support swiping to dismiss." |
| Side panels | `SIDE_PANEL_FRAME_CLASS` in the same file; six files use `SidePanel` | A desktop right-rail idiom. On a phone it is a full-height takeover without push-navigation semantics (no back stack, no edge swipe). |
| Hover-driven previews | `src/features/planner/planner-day-preview-popover.tsx` (`onMouseEnter`), `src/features/planner/calendar-month-day-cell.tsx`, `src/components/ui/tooltip.tsx`, `src/components/ui/anchored-popup-card.tsx` | Hover has no touch equivalent; tap-to-reveal is a fallback rather than the design. |
| Pointer-drag chart inspection | `src/features/insights/grow-score-trend-chart.tsx` (`onPointerMove`) | Works with a finger, but nothing invites a scrub: no handle, no hero number that follows the finger, no haptic tick. |
| Long one-page tabs | `src/features/social/social-surface.tsx` (Leaderboards → Challenges → Team sections stacked), Growth and Goals tabs | One scroll holds several jobs. There is no "glance → tap → deeper" structure, so everything renders at the same depth and density. |
| Responsive grids | 42 `md:grid-cols-*` usages across `src/features` and `src/components` | Layout is authored wide and collapsed narrow, instead of authored narrow and widened. |
| Social backend without a social surface | `FeedReactionKind = "cheer" \| "fire" \| "clap" \| "strong"` in `src/features/social/data.ts` | Reactions exist in data, but `SocialSurface` shows only leaderboards, challenges, and team. Kudos never appear where the work happens (session completion, goal detail). |
| Tabs as destinations only | `src/components/navigation/tabs.ts` (`APP_TABS`) | Four good destinations, but no per-tab navigation stack. Drilling in opens dialogs and panels instead of pushing a page you can swipe back from. |

What is already right and should be kept: four bottom tabs (inside the 3–5
range both Apple and Material recommend), the avatar as a button rather than a
fifth tab, hold-to-complete (`src/components/ui/use-completion-hold.ts` with
`CompletionProgressMark`) which is a genuinely physical interaction, the
selection pair for "where you are" (`SegmentedControl`), and theme roles.

## 2. Method and sources

Two passes of desk research (October 2026) followed by targeted gap-fill:
primary company sources (newsrooms, help centers, design blogs), platform
guidance (Apple HIG, Material 3, WCAG 2.2), usability research (NN/g, Steven
Hoober), behavioral research (Strava kudos study, the STEP UP trial, endowed
progress), and pattern libraries (Mobbin's public studies). Mobbin, Page
Flows, and Screenlane gate full screen libraries behind accounts; their public
blogs and study pages were used, and app claims that rely only on observation
of the apps are marked as such. Full source list at the end.

## 3. App teardowns

Each teardown covers the tab model, home hierarchy, card patterns and nesting
depth, metrics at each level, where social lives, delight mechanics, and what
to steal or avoid.

### Airbnb

- **Tabs.** Explore, Wishlists, Trips, Messages, Profile. The May 2025 rebuild
  kept five tabs and moved the new Homes / Experiences / Services split into a
  category switcher at the top of Explore rather than adding tabs.
  [Airbnb 2025 Summer Release][airbnb-2025]
- **Home.** Search pill, category switcher, then horizontal rows of large
  photo cards. Search expands from the pill into a full-screen step flow
  (observed in app).
- **Nesting.** Card → pushed listing page (photo carousel hero, facts, host,
  reviews, map) with a sticky bottom bar holding price and the one primary
  action. Photos open a full-screen cover. Trips turns a booking into a
  day-by-day itinerary — the object becomes a timeline once it is "yours".
- **Metrics.** Almost none; ratings and a "Guest favorite" badge. Restraint is
  the lesson: a listing earns attention with material, not numbers.
- **Social.** Woven into objects, not a feed: the redesigned profile shows
  where you have traveled and "the people you've met along the way";
  Experiences let you see who's going and message the group.
  [Airbnb 2025 Summer Release][airbnb-2025]
- **Delight.** A "dimensional and beautifully animated interface" — 3D icons
  and motion carry the brand. [Airbnb 2025 Summer Release][airbnb-2025]
- **Steal.** Immersive object pages with a sticky one-action footer; social
  attached to the object; the switcher-inside-a-tab instead of more tabs.
  **Avoid.** Discovery-first home; Cadence's home is about today's work.

### Duolingo

- **Tabs.** Learn (the path), Practice (Super), Leaderboards, Quests (chest),
  Profile, sometimes More. Duolingo moved Quests and Friends Quests into their
  own tab when the path launched. [Duolingo learning path][duo-path]
- **Home.** One vertical path of nodes with unit headers. Tapping a node opens
  a small popover with the lesson topic and Start; the lesson itself is a
  full-screen cover; completion is a celebration sequence. A floating arrow
  jumps back to your current spot after scrolling away.
  [Duolingo learning path][duo-path]
- **Nesting.** Exactly three levels: path → popover → full-screen lesson. The
  path is always where you return.
- **Metrics.** Streak, XP, league rank, hearts — counters, not charts.
- **Social.** Leaderboards (competitive), Friends Quests and Friend Streaks
  (cooperative). Leaderboards lifted learning time 17% and tripled highly
  engaged learners; streak optimizations followed and DAU grew 4.5× over four
  years. [Jorge Mazal, How Duolingo reignited user growth][duo-growth]
- **Delight.** Characters, celebrations, streak milestones. Changing the CTA
  from "Continue" to "Commit to my goal" added about 10,000 daily opens.
  [Mobbin streak study][mobbin-streaks]
- **Steal.** A path that tells you the next step; popover-before-commit;
  cooperative quests. **Avoid.** Fear-based streaks. Mobbin's study of 859
  streak designs found they almost always count days, not progress, and a
  broken fear-based streak "often takes the original motivation with it";
  missing one day barely affects habit formation. [Mobbin][mobbin-streaks]

### Strava

- **Tabs.** Home, Maps, Record, Groups, You (since the May 2021 layout
  overhaul). Record is the center action; Groups bundles Clubs and
  Challenges; You holds profile, activities, and cumulative stats with
  Progress inside. [Velo][strava-nav]
- **Home.** A feed of activity cards from people you follow: map thumbnail,
  title, a three-stat row, kudos and comments. A weekly streak lives under
  You → Progress, restorable by uploading a missed week, with banners at weeks
  2–5 and milestones. [Strava weekly Streaks][strava-streaks]
- **Nesting.** Feed card → pushed activity detail (map, splits, segments,
  kudos list) → segment detail → leaderboard. Four levels, all pushes.
- **Metrics.** Stat rows at glance level; full charts (pace, elevation, heart
  rate) only on the detail page.
- **Social.** The feed is social; kudos is one tap with no composition.
  Receiving kudos made runners run more and more often, and people drifted
  toward the behavior of the friends they gave kudos to.
  [Franken et al., Social Networks 2022][kudos-paper] Local Legends rewards the
  most efforts on a segment in 90 days "regardless of pace" — consistency, not
  speed. [Strava Local Legends][strava-legends]
- **Steal.** One-tap kudos at the moment of completion; consistency
  leaderboards; weekly (not daily) streaks with restore. **Avoid.** An
  infinite feed; Cadence's prior studies already chose a bounded team room.

### Spotify

- **Tabs.** Home, Search, Your Library, and since 2025 a Create (+) button
  for playlists, Blend, and Jam. After backlash it became hideable.
  [Spotify newsroom][spotify-create] [9to5Google][spotify-hide] Profile is the
  avatar at top left.
- **Home.** Filter chips, a grid of recent shortcuts (retrieval first), then
  horizontal shelves (discovery after).
- **Nesting.** The mini-player sits above the tab bar on every tab; tapping or
  dragging it expands a full-screen Now Playing that drags back down. This is
  the canonical "persistent current activity" pattern — iOS 26 even lets a tab
  bar minimize with its accessory inline on scroll. [HIG Tab bars][hig-tabs]
- **Metrics.** Hidden all year, then Wrapped: an annual story sequence that
  turns data into identity and sharing.
- **Steal.** The active-session mini bar; library shelves for objects you
  own; an annual recap. **Avoid.** An action in the tab bar that duplicates an
  existing path (the Create backlash).

### Whoop

- **Tabs.** Home, Health (added in the 2025 redesign for long-term metrics),
  an Action (+) button, WHOOP AI, More. [WHOOP Home screen][whoop-home]
- **Home.** Streak beside the profile icon; three dials (Sleep, Recovery,
  Strain); My Day; My Plan; My Dashboard (customizable tiles). The 2025
  redesign moved to a single scrolling view so Home stays focused on today.
  [WHOOP Home screen][whoop-home]
- **Nesting.** Dial → deep dive explaining contributors. Dashboard tile →
  trend view with weekly, monthly, and six-month ranges.
  [WHOOP Home screen][whoop-home]
- **Metrics.** One number per dial, color-banded (Recovery green 67–99%,
  yellow 34–66%, red 1–33%); trends one tap away. Metrics can be hidden
  entirely. [WHOOP Home screen][whoop-home]
- **Social.** Teams and leaderboards live outside Home; an organization can
  hide metrics for members.
- **Steal.** Score → contributors → trend; fixed top plus customizable lower
  dashboard; "hide metrics" as respect. **Avoid.** A composite score Cadence
  cannot explain from first principles.

### AllTrails

- **Tabs.** Explore, Saved, Navigate, Community, Profile (help center; one
  unofficial design write-up calls Navigate "Navigator").
- **Home.** Map and list as two views of the same results, with a list sheet
  over the map. A former AllTrails designer's rework showed trail cards only
  after a pin is chosen and aligned map and list one-to-one; mobile map
  adoption rose from 12% to 28% and saves from the map rose 15%.
  [Emmi Laakso case study][alltrails-map]
- **Nesting.** Pin → card → pushed trail page (hero photo, stats row,
  elevation profile, reviews, conditions) → Navigate full-screen cover.
- **Metrics.** Distance, elevation gain, time, difficulty; an elevation
  profile is the signature chart.
- **Social.** Reviews and recent activity attached to each trail, plus a
  Community tab.
- **Steal.** Map/list duality with a detented sheet; an elevation-profile
  chart for a goal's journey. **Avoid.** Carousels that fight the map.

### Others, briefly

- **Apple Fitness / Health.** Summary is a bento of tiles; Health shows
  Pinned and Highlights. A small Trends chart expands into a large chart
  "that uses the same style, colors, marks, and annotations".
  [HIG Charting data][hig-charting] Apple also says never to reuse Activity
  rings for other data — Cadence should not ship triple concentric rings.
  [HIG Activity rings][hig-rings]
- **Oura.** Five tabs condensed into three: Today, Vitals, My Health. Today
  focuses on "one big thing", designed like "the 'Top Stories' page of a news
  app"; Vitals cards tap into detail and trend views and swipe between dates.
  [Oura new app experience][oura-tabs] [Oura app design][oura-2025]
- **Headspace / Calm.** A Today tab with one recommended session; gentle
  streaks.
- **Instagram.** A stories rail is the bounded "what's new from people"
  pattern; DMs and Reels moved forward in the 2025 tab bar (observed).
- **Things 3.** Today list, swipe to schedule, a Magic Plus you drag to where
  the new item goes.
- **Robinhood / Revolut.** Hero number plus a chart; scrubbing moves a cursor
  and the hero number follows the finger. Revolut's home is a balance and
  three buttons. [Mobbin dashboards study][mobbin-dashboards]
- **Linear mobile.** Inbox with configurable swipe actions.

### Cross-app patterns worth naming

1. **Vocabulary beats metrics.** "Close your rings", "streak", "readiness"
   become words people use. Mobbin's study of 2,108 dashboards: give users
   vocabulary for accomplishments, answer the "so what" before they ask, and
   choose what to leave out. [Mobbin dashboards study][mobbin-dashboards]
2. **Glance → tap → deeper.** Every app above has a glance level (tile, dial,
   card), a scoped level (sheet or popover), and a full level (pushed page).
3. **Social is attached to an object.** Kudos on an activity, reviews on a
   trail, "who's going" on an experience. Feeds exist, but the interaction
   that drives behavior is a one-tap response to someone's work.
4. **One persistent "now".** Spotify's mini-player, Strava's Record, Whoop's
   Action button: the current activity is always one tap away.

## 4. Mobile-forward principles

1. **Three to five tabs, always visible, never actions.** Tabs are
   destinations; keep the bar visible except under a modal. Labels are one or
   two words, never removed. Re-tapping the current tab returns that tab to
   its root and scrolls to top. Do not swipe between tabs. Each tab keeps its
   own navigation stack and scroll position when you leave and come back.
   [HIG Tab bars][hig-tabs] [Material navigation bar][m3-navbar]
2. **Choose the container by the job.** Push a page when the content is a
   place you may navigate onward from (goal detail, metric detail, teammate).
   Use a sheet for a scoped task or quick look tied to the current screen
   (log a session, kudos list, filters). Use a full-screen cover for a focused
   multi-step flow (create a goal, the check-in, a session timer). Never stack
   sheets; close one before opening the next; never put a navigable detail
   page in a sheet. [HIG Sheets][hig-sheets] [NN/g bottom sheets][nng-sheets]
3. **Sheets are physical.** Medium and large detents, a grabber that drags
   and taps to cycle, swipe down to dismiss, plus a visible Close button and
   Back support for people who do not swipe. [HIG Sheets][hig-sheets]
   [NN/g bottom sheets][nng-sheets]
4. **One primary job per screen.** Agenda: do today's sessions. Goals: see and
   open your goals. Growth: understand progress. Community: respond to your
   team. Each screen has one obvious primary action, placed in a sticky footer
   or as the first row — not repeated in every card.
5. **Glance → tap → deeper, three levels by default.** Level 1 is a tile or
   row with a number and at most a word-sized chart. Level 2 is a sheet or
   popover that answers "what is this and what can I do". Level 3 is a pushed
   page with the full chart, history, and settings. A fourth level is allowed
   only for list items inside a detail page (one session, one teammate).
6. **The middle of the screen is the easiest place to touch.** Hoober's field
   study: 49% hold one-handed, 36% cradled, 15% two-handed; later work shows
   people prefer to touch and look at the center. Put primary content and the
   most-tapped controls in the vertical middle; keep destructive actions out
   of the bottom corners where palms land. Bottom placement is about
   reachability of the tab bar, not a rule that every control belongs low.
   [Hoober 2013][hoober-2013] [Hoober 2017][hoober-2017] [NN/g][nng-sheets]
7. **Targets are 44 pt with spacing.** Apple's default is 44×44 pt (28 pt
   minimum); Material uses 48×48 dp; WCAG 2.2 AA requires at least 24×24 CSS
   px or equivalent spacing. Treat 44 as the floor for anything a thumb hits.
   [HIG Accessibility][hig-a11y] [WCAG 2.5.8][wcag-target]
8. **Gestures accelerate; buttons guarantee.** Swipe-to-complete, drag sheets,
   and edge-swipe back are shortcuts; each has a visible equivalent (a check
   button, a Close button, a Back chevron). Custom gestures must be
   discoverable and never the only way. [HIG Gestures][hig-gestures]
9. **Large titles collapse.** A large title at rest tells you where you are;
   on scroll it collapses into a compact bar title so content gets the space.
10. **Lists for things you act on, carousels for things you browse.**
    Horizontal shelves suit a library of owned objects (goal cards, medals);
    today's work is a vertical list. A carousel must show a peek of the next
    item and never hide the only path to an item.
11. **Feedback is immediate, celebration is earned.** Every tap acknowledges
    within 100 ms (pressed state, optimistic update). A completion gets a
    short haptic tick and a mark that fills; finishing a day, week, or
    milestone gets a celebration that names the accomplishment and offers the
    next step, then gets out of the way. Haptics complement visuals and stay
    consistent. [HIG Playing haptics][hig-haptics]
12. **Motion explains where things went.** Pushes slide in from the trailing
    edge and back out; sheets rise from the bottom; an expanding card grows
    from the card. Respect reduced motion by swapping slides for fades.
13. **Empty and loading states teach.** Skeletons shaped like the content;
    empty states show the first action ("Add a session"), never a blank card.
    Use endowed progress honestly — a goal that starts with its first
    milestone pre-filled was completed 34% of the time versus 19% for the same
    effort without the head start. [Nunes and Drèze, endowed progress][endowed]
14. **Density by level.** Glance levels are sparse (one number, one word,
    one mark). Detail levels may be dense, but in titled sections with one
    chart each. Prefer whitespace over another tile.
15. **Restraint over dashboard.** One in five apps make a dashboard their
    home; the good ones protect people from the data and say the "so what"
    first. [Mobbin dashboards study][mobbin-dashboards]
16. **Social is respectful by default.** One-tap kudos, no composition
    required; competition is opt-in and small-group; nothing shames a miss.
    Avoid dark patterns (confirm-shaming, nagging, obstruction).
    [FTC Bringing Dark Patterns to Light][ftc-dark]

## 5. Charts and visuals

**When a chart beats a number.** Use a number when the question is "where am
I?" (3 of 4 this week). Use a chart when the question is "which way am I
moving?" or "where are the gaps?". Apple: use a chart to highlight a few key
points, keep it simple, let people choose when to see more, and add a
headline that states the takeaway. [HIG Charting data][hig-charting]

| Visual | Best for | Glance size | Detail size | Notes |
| --- | --- | --- | --- | --- |
| Sparkline | Direction over time beside a number | Word-sized, about 64×20 | Not used; expands to a line chart | Tufte's "data-intense, design-simple, word-sized graphics". [Tufte][tufte] |
| Progress ring | Share of one bounded target (this week's sessions) | 28–56 pt | 120–160 pt with the number inside | One ring per goal. Never three concentric rings (Activity rings are reserved). [HIG Activity rings][hig-rings] |
| Week bars | Per-day counts against a target line | 7 bars in about 96×32 | Full width, labeled days, tap a bar | Bars suit sums like sessions per day. [HIG Charts][hig-charts] |
| Heat grid / calendar | Consistency and gaps over weeks or months | 7×4 to 7×12 cells | Full year, tap a cell for that day | Scannable in seconds; Cadence already has heatmap tokens. [Mobbin][mobbin-dashboards] |
| Progress bar | Milestone journeys and quests | Full row width, 4–6 pt | With milestone ticks and labels | Shows endowed progress honestly. |
| Scrub line chart | Trend with history (grow score, sessions per week) | — | Full width, 160–200 pt tall, range toggle | Hero number follows the finger. |

**Sizing per level.** Glance tiles get one number plus at most one
word-sized chart. Sheets get one medium chart with a takeaway headline. Pushed
pages get the full chart, a range toggle (1W · 1M · 3M · 1Y), and a list
underneath. Keep the same marks and colors from tile to page so the small
chart reads as a preview of the large one. [HIG Charting data][hig-charting]

**Touch interactions.** Scrub: press and drag along a line chart; a cursor
snaps to the nearest point and the headline number and date update in place.
Tap-to-inspect: tapping a bar or cell selects it and shows its value in a
fixed readout above the chart — never a floating hover tooltip, which is
inaccessible on touch. [Horak et al., responsive visualization][horak]
Range toggles: a segmented control above the chart, using the selection pair.

**Anti-patterns.** Pie and donut charts for anything but one bounded share;
dual axes; legends that need a lookup (label lines directly); hover-only
tooltips; tiny axis text; animated charts that delay reading; a chart on
every tile; triple concentric rings.

## 6. How goals, metrics, and social fit together

The model is one object — the **goal** — viewed at three depths, with
**sessions** as the unit of work and **kudos** as the unit of social
response. Metrics are always about a goal or the sum of goals; social is
always about a session or a goal.

```mermaid
flowchart TD
  subgraph Tabs
    A[Agenda: today's sessions]
    G[Goals: library of goal cards]
    W[Growth: progress and trends]
    C[Community: team room]
  end
  AV((Avatar)) -->|sheet| P[Profile and settings]
  A -->|hold to complete| S[Session done]
  S -->|celebration| K[Kudos from teammates]
  A -->|tap row| GD[Goal detail page]
  G -->|tap card| GD
  W -->|tap metric tile| MS[Metric sheet]
  MS -->|Show all| MD[Metric detail page]
  MD -->|tap a goal| GD
  C -->|tap activity| GD
  C -->|tap teammate| TM[Teammate page]
  GD -->|sheet| LOG[Log or edit session]
  GD --> GK[Kudos and team on this goal]
```

```mermaid
flowchart LR
  L1[Level 1 glance: row, tile, card] --> L2[Level 2 scoped: sheet or popover]
  L2 --> L3[Level 3 place: pushed page]
  L3 --> L4[Level 4 item: one session or teammate]
  L1 -.-> R[Ring, sparkline, number]
  L2 -.-> M[One medium chart plus takeaway]
  L3 -.-> F[Full chart, range toggle, history]
```

- **Goal cards** are the hero object. They appear as material cards in Goals
  (shelves or a list), as compact rows in Agenda, and as the hero of the goal
  detail page. The card is the same object everywhere; only its size changes.
- **Metrics** live at three depths: a ring or count on the goal row; a
  metric sheet (one chart and a takeaway) from Growth tiles; and a full
  metric page with range toggles and scrubbing.
- **Social** is woven in three places: kudos appear on a completed session
  (in Agenda and on the goal page); the goal detail page shows teammates
  sharing that goal; Community is a bounded team room — this week's team
  activity, one cooperative quest, and people — not an infinite feed.
  Competition (leaderboards) is one section inside the room, opt-in.

### Agreement and divergence with earlier studies

Agrees with the navigation reorganization, application design guide,
destination, profile, and first-principles studies: four tabs plus the avatar
as a button; social as accountability rather than a feed; cards reserved for
distinct objects; Growth owns progress; the check-in is an overlay.

Diverges deliberately:

1. **Stack push inside tabs** instead of one long page or dialog for details.
2. **Real sheets with detents** instead of dialogs styled as sheets.
3. **A drill pattern for Growth** (tile → sheet → page) instead of a long
   stack of sections.
4. **Kudos woven into goal detail and session completion**, using the
   reaction kinds that already exist in the data model.
5. **A bounded team room** that is explicitly finite: it ends ("You're caught
   up") rather than scrolling forever.
6. **Competition is allowed, opt-in.** The STEP UP trial found competition
   produced the largest and most durable increase in steps (+920/day versus
   +689 support and +637 collaboration), so the room offers a small-group
   board beside the cooperative quest rather than banning ranks.
   [Patel et al., JAMA Internal Medicine 2019][stepup]

## 7. The ten concepts

Each concept has the same four tabs (Today/Agenda, Goals, Growth, Team) and
the avatar → profile sheet, shares the same seed data, and propagates actions
across tabs (complete a session in one tab and Growth, Goals, and Team update).
Each differs in its organizing idea.

| # | Concept | Inspired by | Organizing idea |
| --- | --- | --- | --- |
| 1 | Bento | Apple Fitness, Whoop | Today is a bento of tiles; each tile expands into a detented sheet, then pushes to detail. |
| 2 | Club | Strava | A center Log action plus a bounded team activity room with one-tap kudos. |
| 3 | Path | Duolingo | Each goal is a node path; tap a node for a popover; cooperative team quest instead of guilt streaks. |
| 4 | Atlas | AllTrails | Goals as pins on stylized terrain with a list sheet; trail-style goal detail with an elevation-style progress chart. |
| 5 | Shelf | Spotify | Goals as a library of card shelves; an active-session mini bar expands into a full-screen Now view. |
| 6 | Readiness | Whoop, Oura | One momentum dial drills into contributors, then into a contributor's trend. |
| 7 | Listing | Airbnb | Immersive goal cards with material; pushed detail pages with a sticky action footer. |
| 8 | River | Calendar timelines | One continuous vertical day timeline with a now marker; teammates' activity woven in; zoom to week and season. |
| 9 | Deck | Card stacks | Today's sessions as a swipeable stack: right to complete, left for later. |
| 10 | Coach | Whoop AI, Oura Advisor | A conversational home: briefing first, suggested action chips that act in place. |

The comparison, recommended direction, and open questions are added once the
concepts are built (see section 8).

## Sources

[airbnb-2025]: https://news.airbnb.com/airbnb-2025-summer-release/
[duo-path]: https://blog.duolingo.com/new-duolingo-home-screen-design/
[duo-growth]: https://www.lennysnewsletter.com/p/how-duolingo-reignited-user-growth
[mobbin-streaks]: https://mobbin.com/blog/streaks-are-about-losing-a-study-of-859-streak-designs
[mobbin-dashboards]: https://mobbin.com/blog/what-good-dashboard-design-looks-like
[strava-nav]: https://velo.outsideonline.com/road/road-racing/strava-overhauls-app-layout-with-new-groups-you-and-maps-sections/
[strava-streaks]: https://support.strava.com/en-us/articles/15401580-streaks-on-strava
[strava-legends]: https://support.strava.com/en-us/articles/15401751-local-legends
[kudos-paper]: https://doi.org/10.1016/j.socnet.2022.10.001
[spotify-create]: https://newsroom.spotify.com/2025-05-07/experience-a-new-dimension-of-music-discovery-with-more-controls-and-enhanced-tools/
[spotify-hide]: https://9to5google.com/2025/08/01/spotify-update-remove-create-button/
[whoop-home]: https://www.whoop.com/us/en/thelocker/the-all-new-whoop-home-screen/
[alltrails-map]: https://emmilaakso.com/alltrails-map-based-discovery/
[oura-tabs]: https://ouraring.com/blog/new-oura-app-experience/
[oura-2025]: https://ouraring.com/blog/new-app-design/
[hig-tabs]: https://developer.apple.com/design/human-interface-guidelines/tab-bars
[hig-sheets]: https://developer.apple.com/design/human-interface-guidelines/sheets
[hig-charting]: https://developer.apple.com/design/human-interface-guidelines/charting-data
[hig-charts]: https://developer.apple.com/design/human-interface-guidelines/charts
[hig-rings]: https://developer.apple.com/design/human-interface-guidelines/activity-rings
[hig-gestures]: https://developer.apple.com/design/human-interface-guidelines/gestures
[hig-haptics]: https://developer.apple.com/design/human-interface-guidelines/playing-haptics
[hig-a11y]: https://developer.apple.com/design/human-interface-guidelines/accessibility
[m3-navbar]: https://m3.material.io/components/navigation-bar/guidelines
[nng-sheets]: https://www.nngroup.com/articles/bottom-sheet/
[wcag-target]: https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html
[hoober-2013]: https://www.uxmatters.com/mt/archives/2013/02/how-do-users-really-hold-mobile-devices.php
[hoober-2017]: https://www.uxmatters.com/mt/archives/2017/07/design-for-fingers-touch-and-people-part-3.php
[tufte]: https://www.edwardtufte.com/notebook/sparkline-theory-and-practice-edward-tufte/
[horak]: https://doi.org/10.1201/9781003090823-2
[endowed]: https://doi.org/10.1086/500480
[stepup]: https://jamanetwork.com/journals/jamainternalmedicine/fullarticle/2749761
[ftc-dark]: https://www.ftc.gov/reports/bringing-dark-patterns-light

Pattern libraries consulted: Mobbin (public blog and study pages; screen
library requires an account), Page Flows (flow videos are paid), Screenlane
(public inspiration feed).
