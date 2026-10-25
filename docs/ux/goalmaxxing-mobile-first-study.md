# Mobile-first study

Status: **Exploratory. Not a lock.** Spatial Plan (B) stays the Home lock,
Gazetteer + Soft paper + Nest stays the brand lock, and production tabs
(Agenda · Goals · Growth · Community, avatar as a button) are unchanged.
This study is the design brief for the Expo app (`apps/mobile`) and for the
phone layout of the web app.

Clickable study: `/ux/mobile` — ten concepts, each with all four tabs and
nested levels. "By tab" compares one tab across all ten. On a phone the
concepts run full screen; on a desktop they run inside a 393 × 852 frame.

## TL;DR

**Diagnosis.** We design a page for a laptop and then fit it onto a phone.
A phone app is not a narrow page. It is a small set of places you move
between with one thumb. Each place answers one question, and almost
everything on screen can be touched to go one level deeper. Our phone UI
still behaves like a website: permanent header chrome, chips acting as a
second tab bar, long dashboards that open on charts, dialogs where a sheet
belongs, and objects that are pictures rather than doors.

**What the best apps share.** Airbnb, Duolingo, Strava, Spotify, Whoop and
AllTrails look nothing alike, but they agree on structure:

1. Three to five tabs that are *places*, each keeping its own history.
2. A tab root is a **glance** built from a few summary objects.
3. Every summary object opens **one level deeper**: a card becomes a detail,
   a detail offers a deep dive. Nothing important is more than three taps
   from a tab root.
4. The primary action is a **thumb-reach object** (Strava's Record, Whoop's
   +, Spotify's mini-player, Duolingo's glowing next node), not a header
   button.
5. Charts appear as **small, axis-free previews** that tap through to an
   interactive, full-width chart with a range control and scrubbing.
6. Touch is answered **instantly and physically**: press states on contact,
   springs, haptics with meaning, gestures with button equivalents.

**Recommendation.** Build the native app as a hybrid of concepts from this
study: a native Spatial Plan Agenda (Timeline + Terrain), a persistent
**Now bar** for one-handed completion from any tab (Shelves), **Wallet** goal
cards that come forward into their own detail, and a **Dials + Record**
Growth glance with drillable charts. Community becomes co-op first (a Duo
quest with two-color progress), with kudos as a quiet second layer. Widgets
and a Live Activity carry the same hierarchy outside the app. Details and
phasing are in [Proposal](#proposal).

---

## 1. Why web-first fails on a phone

### Web habits and their phone-native replacements

| Web-first habit | What a phone app does instead | Why |
|---|---|---|
| A page with many sections | A stack: glance, then drill | One thumb, small viewport, frequent short visits |
| Header nav, wordmark, utility buttons | Tab bar of destinations; chrome recedes on scroll | Content is the layer; the top of the screen is the hardest to reach |
| Chips or in-page tabs as a second nav row | One tab bar; a segmented control only for parallel views of the same content | Two navigation systems compete for the same job |
| Modal dialog in the middle of the screen | Bottom sheet with detents, visible close, swipe down | Keeps context; reachable; resizable |
| Hover reveals | Press states, long-press context menus, swipe actions | There is no hover; there is a thumb |
| Clicking a row opens a form | The row opens a readable object; editing is a deliberate step | People read far more often than they write |
| Save button at the end of a form | Immediate commit with undo, or an explicit draft bar | Short sessions, interruptions, backgrounding |
| Charts with axes, legends and tooltips | Takeaway sentence + small preview; interactive chart one level down | Small screen; the finger covers what it touches |
| Breadcrumbs and browser back | Back button + edge swipe; each tab keeps its stack | Spatial memory; returning to where you were |
| A toast to confirm everything | Inline state change + haptic; toasts only for undo | The finger is already on the object that changed |
| The site is the product | Widgets, Live Activities, notification actions, share sheets | A habit app lives on the Lock Screen most of the day |

### Evidence in our product today

These are observations from the code at `274a9f4c`, not opinions about
visual polish.

- **The Expo app is a port.** `apps/mobile/app/(tabs)/_layout.tsx` uses the
  JavaScript tab bar with Unicode glyphs (`▣`, `▤`, `◎`) as icons and
  10 px uppercase tracked labels. Its tab list comes from
  `packages/shared/src/navigation/tabs.ts` (Agenda, Growth, Community) while
  web uses `src/components/navigation/tabs.ts` (Agenda, Goals, Growth,
  Community). Two lists for one concept have already drifted.
- **Sheets are slides, not sheets.** `@gorhom/bottom-sheet` is mounted in
  `apps/mobile/app/_layout.tsx`, but the checklist, calendar, public profile
  and coach surfaces use React Native `Modal` with `animationType="slide"`:
  no detents, no drag to resize, no non-modal sheet that keeps context.
- **Haptics have one word.** `apps/mobile/src/lib/haptics.ts` exposes a light
  impact, called on completion in two hooks. That is a reasonable choice for
  frequent completions, but there is no selection tick for pickers and
  scrubbing, no snap feedback for sheets and drags, and no outcome feedback
  for bigger moments such as saving a plan or finishing a week.
- **Web on a phone carries desktop chrome.** The application design guide
  already lists the chrome tax (wordmark, XP, New Goal, Duo), chips that
  pretend to be a second tab bar, cards as the default atom, Growth opening
  as a long dashboard, and Community treating Feed, Challenges, Leaderboards
  and Team as equals. The web `BottomSheet` is a Radix dialog fixed to the
  viewport without detents or drag.

Web-side evidence, by file (paths relative to `apps/cadence`):

| Pattern | Where | What a phone app does instead |
|---|---|---|
| A sheet that is a styled dialog | `src/components/ui/bottom-sheet.tsx` (`BOTTOM_SHEET_FRAME_CLASS` on Radix `DialogContent`; a centered card at `md`) | Detents, a grabber that drags and cycles, swipe down to dismiss |
| A desktop right rail | `SIDE_PANEL_FRAME_CLASS` in the same file | A push onto the tab's stack, with back and edge swipe |
| Hover previews | `src/features/planner/planner-day-preview-popover.tsx` (`onMouseEnter`), `src/components/ui/tooltip.tsx`, `src/components/ui/anchored-popup-card.tsx` | Tap to open a sheet or popover; long-press for a menu |
| A chart read by pointer drag | `src/features/insights/grow-score-trend-chart.tsx` (`onPointerMove`) | A visible scrub handle, the readout in the header, a range control |
| One long page per tab | `src/features/social/social-surface.tsx` stacks Leaderboards, Challenges and Team | A glance root with doors into each part |
| Layouts authored wide | 42 `md:grid-cols-*` uses across `src/features` and `src/components` | Authored narrow first, widened later |
| Reactions in data, not in the UI | `FeedReactionKind` (`cheer`, `fire`, `clap`, `strong`) in `src/features/social/data.ts`; no reaction UI in `SocialSurface` | One-tap kudos on a finished session and on the goal page |
| Destinations without stacks | `APP_TABS` in `src/components/navigation/tabs.ts` | Each tab owns a stack and keeps its state |

What is already right: four tabs, the avatar as a button, the 480 ms
completion hold (`src/components/ui/use-completion-hold.ts` with
`CompletionProgressMark`), the selection pair in `SegmentedControl`, and
theme roles.

None of these are bugs. They are what happens when the phone is the last
breakpoint instead of the first design target.

---

## 2. How the best consumer apps are built

Steal the decision, not the skin. Each entry lists structure first, because
structure is what transfers.

### Airbnb (2025 redesign)

- **Tabs:** Explore · Wishlists · Trips · Messages · Profile. Explore is for
  browsing, Trips is for what you have committed to, Messages is for people.
- **Home hierarchy:** a floating search pill on top, top-level tabs (Homes,
  Experiences, Services) with dimensional, animated icons, then large listing
  cards with a swipeable photo carousel and a heart.
- **Nesting:** tapping the search pill expands it into a full-screen, stepped
  flow (where → when → who) instead of a form. A listing card pushes a detail
  page whose bottom bar keeps the price and the primary action in reach.
- **Trips** is a living itinerary: what is happening now sits on top, then
  the rest of the plan in time order, each item opening into a detail with
  everything you need on the day.
- **Steal for Goalmaxxing:** a "happening now" hero over a time-ordered plan;
  creation as a stepped full-screen flow launched from a pill; tabs whose
  icons animate on selection; a sticky bottom bar with the primary action on
  detail pages.
- **Reject:** marketplace density, and search as the Home of a habit app.

### Duolingo

- **Tabs:** Learn (the path), practice and league surfaces, Quests, Profile
  and Shop. Labels are short and icons are illustrated.
- **Home hierarchy:** one vertical path. The current node is large and
  bobbing with a "Start" bubble, earlier nodes are done, later nodes are
  visible but quiet. Units are colored bands with a "Guidebook" door.
- **Nesting:** a node opens a small popover card with one big button. The top
  bar has three status chips (streak, gems, hearts); each opens a dropdown
  panel instead of navigating away.
- **Why the path:** Duolingo replaced its skill tree with a single linear
  path in 2022 so learners stop choosing and simply continue.
- **Friends Quests:** a weekly co-op goal with one friend, five days to
  finish, one progress bar split into two colors (you and your partner), and
  preset nudges. Duolingo reports that learners who follow friends are 5.6×
  more likely to finish their course.
- **Steal:** one obvious next step; sequence as a visible path; status chips
  that open in place; co-op goals with two-color shared progress; generous,
  satisfying completion feedback.
- **Reject:** daily streak anxiety, loss-framed notifications, gem and heart
  economies. Our streak unit should be the cadence period, not the day.

### Strava

- **Tabs:** Home · Maps · Record · Groups · You. Record is a center action in
  the tab bar, not a destination.
- **Home hierarchy:** a feed of activity cards. Each card is a small map,
  three stats and a kudos button. Tapping the card pushes the activity.
- **You → Progress:** a weekly bar chart with range chips; tapping a week
  selects it and lists that week's activities, each of which pushes its
  detail. Three levels: chart → week → activity.
- **Weekly streaks:** Strava counts weeks with at least one activity
  (Monday–Sunday, 60 seconds or longer), shows the streak above a calendar
  with a flame on the open week, and restores a streak when an activity from
  that week is uploaded later. A rest day never breaks anything.
- **Record flow:** a full-screen modal with one huge Start button; finishing
  shows a summary you can share.
- **Steal:** a center action for the thing you do most; the
  chart → bucket → item drill; weekly streak units with restore; kudos as a
  one-tap acknowledgement.
- **Reject:** the infinite social feed as Home; segment leaderboards that
  turn every session into a competition.

### Spotify

- **Tabs:** Home · Search · Your Library, plus a Create or Premium slot. The
  mini-player sits above the tab bar on every screen.
- **Home hierarchy:** a time-of-day greeting, filter chips, a 2 × 3 grid of
  shortcuts to what you are most likely to resume, then horizontal shelves.
- **Library:** chips (Playlists, Artists, Albums), sort, a grid/list toggle,
  and up to four pinned items (pin by swipe or long-press).
- **Nesting:** the mini-player expands into a full-screen Now Playing view and
  collapses with a swipe down. Long-press anything for a context menu.
- **Wrapped:** a full-screen story sequence. Tap right to advance, left to go
  back, hold to pause; each card states one finding; the last card is a
  pre-sized share image. Spotify built it from a small set of reusable
  templates.
- **Steal:** resume shortcuts at the top of Home; a persistent "now" object
  that expands; pins and chips instead of nested folders; recaps as earned,
  sequenced stories.
- **Reject:** algorithmic shelves that pad the screen with content we do not
  actually have.

### Whoop (2025 home)

- **Navigation:** home, plus a + action in the navigation bar for logging,
  coaching and other actions; long-term health has its own place.
- **Home hierarchy:** three dials (Sleep, Recovery, Strain) at the top. Each
  dial opens a deep dive that explains the number, lists what contributed,
  and shows the trend. Below the dials sit the day, the plan and a dashboard
  of tiles.
- **Dashboard:** a pencil enters edit mode; tiles reorder by drag; each tile
  opens its trend with week, month and six-month views.
- **Steal:** a few trusted numbers as doors, each with a deep dive that says
  what the number means and what moved it; a customizable tile dashboard
  under the primary content.
- **Reject:** opening on scores when the job is doing today's work (our
  Direction C lesson). Dials must sit above, not instead of, the next action.

### AllTrails (and Apple Maps, Find My)

- **Structure:** the map is the canvas; a non-modal bottom sheet with three
  heights (peek, half, full) is how you move through it. A floating search
  pill and filter chips sit on top, with a Map/List toggle.
- **Nesting:** tapping a pin retargets the sheet to that trail; the trail
  page has a hero, a stats row and an elevation profile you can press and
  hold to read any point. An AllTrails redesign case study reports map
  adoption rising from 12% to 28% once the map became primary.
- **Criticism worth keeping:** recent user complaints (2026) say the sheet
  covers the map and expands even when it has nothing to show. A persistent
  sheet must stay small when it has little to say.
- **Steal:** a canvas plus a persistent sheet for anything spatial (a month);
  tap on the canvas to retarget the sheet; press-and-hold scrubbing on
  profile charts.
- **Reject:** a sheet that grows to cover the thing it describes.

### Supporting references

| App | Structural decision | Use in Goalmaxxing |
|---|---|---|
| **Apple Fitness / Health** | A summary of cards; Edit Summary to add, swap, move and remove; each card opens its history; Trends compare the last 90 days with the last 365 | A tile glance with an edit mode; trends as a comparison sentence plus a chart |
| **Apple Wallet / Apple Card** | A stack of cards; tap one and it comes forward while the others tuck below; Apple Card's weekly activity bars are colored by category | Goal cards as a stack; category-stacked weekly bars |
| **Things 3, Structured, Fantastical** | Time as layout; a week strip that pulls down into a month; swipe actions on rows; drag to reschedule | A native Spatial Plan Agenda |
| **Instagram Stories, Wrapped** | A linear sequence with tap zones and a progress row | Week and month recaps |
| **iOS 18 zoom transition** | The tapped cell morphs into the page and can be dragged back | Card → detail in tile and wallet layouts |

---

## 3. Structure: how phone apps nest

### The four levels

Every tab in a good phone app follows the same ladder. Each level answers a
narrower question and adds one kind of interaction.

| Level | Question | Typical form | Interaction | Example |
|---|---|---|---|---|
| **Glance** (tab root) | What matters right now? | 3–6 summary objects | Tap to open | Whoop dials, Spotify shortcuts |
| **Card** | What is this thing? | A row, tile or card with one fact and one door | Tap, hold, swipe, long-press | Strava activity card |
| **Detail** | Everything about this thing | A pushed page or a large sheet | Act on it, scroll | Airbnb listing, Whoop deep dive |
| **Deep dive** | How has it changed, and why? | Interactive chart, history, contributors | Scrub, change range, tap a bucket | Strava week → activity, Apple Health "Show All Data" |

Rule of thumb: **no fact more than three taps from a tab root, and no more
than three pushes deep.** If a flow needs more, it is a task and belongs in
a full-screen flow or a sheet.

### Choosing the container

| Job | Container | How it ends | Examples |
|---|---|---|---|
| Go deeper and stay a while | **Push** onto the tab's stack | Back button or edge swipe | Strava activity, Whoop deep dive |
| Do a quick task without losing context | **Sheet** at a medium detent, expandable | Swipe down, close button, tap outside | Maps place card, Airbnb filters |
| Keep a canvas visible while browsing | **Persistent sheet** (peek / half / full) | Collapses, never dismisses | AllTrails, Find My |
| A focused, multi-step flow | **Full-screen modal** | Cancel, with a discard check | Airbnb search, Strava record |
| The object becomes the page | **Zoom** (shared element) | Swipe down or back | iOS 18 zoom, App Store Today |
| One more fact, no navigation | **Expand in place** | Tap again | Spotify "show more", Things |
| A linear sequence | **Pager / stories** | Swipe down or close | Wrapped, Stories |
| Quick actions on an object | **Context menu** (long-press) | Tap outside | iOS context menus |
| A status chip's detail | **Popover / dropdown panel** | Tap outside | Duolingo top-bar chips |

Sheet rules (NN/g and Apple): a modal sheet always has a visible close
control and also closes on swipe down and tap outside; a non-modal sheet that
expands to full height becomes modal; never stack a sheet on a sheet; never
put a page people navigate onward from (a product detail, a goal) in a
sheet. Apple's system detents are medium (about half) and large; include a
grabber that drags and also cycles detents on tap.
([HIG: Sheets](https://developer.apple.com/design/human-interface-guidelines/sheets),
[NN/g: Bottom Sheets](https://www.nngroup.com/articles/bottom-sheet/))

### Tabs and stacks

- Tabs are **destinations**, three to five, labeled under the icon. Never put
  an action in a tab slot, except a single center action that is clearly
  styled as an action (Strava, Whoop).
- **Each tab owns a stack and keeps it.** Switching tabs and coming back
  returns you to the same screen at the same scroll position.
- **Tapping the active tab pops to its root; tapping again scrolls to top.**
- iOS 26 floating tab bars minimize while you scroll down, and a **bottom
  accessory** (like Music's mini-player) can ride with the tab bar. This is
  the native home for a persistent "now" object.

### Goals, metrics and social on the ladder

One object — the **goal** — is seen at every depth. **Sessions** are the
unit of work and **kudos** the unit of social response. Every metric is about
a goal or the sum of goals; every social moment is about a session or a goal.

```mermaid
flowchart TD
  subgraph Tabs
    A[Agenda: today's sessions]
    G[Goals: goal cards]
    W[Growth: progress and trends]
    C[Community: team room]
  end
  AV((Avatar)) -->|sheet| P[Profile and settings]
  A -->|hold to complete| S[Session done]
  S -->|stamp and tick| K[Kudos from the crew]
  A -->|tap row| GD[Goal detail]
  G -->|tap card| GD
  W -->|tap a door| MS[Deep dive: chart with range and scrub]
  MS -->|tap a bar| WK[That week's sessions]
  WK -->|tap a session| GD
  C -->|tap a moment| GD
  C -->|tap a person| TM[Teammate]
  GD -->|sheet| LOG[Log or move a session]
  GD --> GK[Who shares this goal, and their kudos]
```

```mermaid
flowchart LR
  L1[Glance: dial, tile, row] --> L2[Card or sheet: one fact, one door]
  L2 --> L3[Detail: a pushed page]
  L3 --> L4[Deep dive: one week, one session, one person]
  L1 -.-> R[Number, ring or pips]
  L2 -.-> M[Preview chart without axes]
  L3 -.-> F[Interactive chart, range control, scrub]
```

- **Goal cards** are the hero object: a compact row in Agenda, a card in
  Goals, the hero of the goal detail. Same object, different size.
- **Metrics** sit at three depths: a ring or pips on the row, a preview on
  the card or tile, the interactive chart in the deep dive.
- **Social** is woven in, not stacked on: kudos land on a finished session
  and on the goal page; the goal page shows who shares it; Community is a
  bounded team room that ends ("You're caught up"), with competition one
  level down.

### Bento: when tiles beat lists

Tiles work when the objects are **different kinds of things** (today, the
week, a partner, a record), each with one headline fact. Lists work when the
objects are **the same kind of thing** in an order (today's sessions). A
tile grid of identical goals is a list wearing a costume.

- Two-column base grid with 1 × 1, 2 × 1 and 2 × 2 tiles.
- One fact and one door per tile; at most six tiles above the fold.
- Small tiles show static marks (no axes); the detail shows the interactive
  version with the same shape and colors.
- An edit mode (long-press or an Edit button) adds, removes and reorders, as
  in Apple Fitness and Whoop.

### Sections and layout rhythm

- **Order sections by urgency:** now → today → this week → long term →
  people. A screen answers one question; sections answer its parts.
- **Each section is a title, a one-line takeaway, the content and a door**
  ("See all").
- **Horizontal shelves** for peers you browse (goals to resume, partner
  moments). Let the next card peek by about 15% so scrolling is obvious. At
  most one or two shelves above the fold.
- **Vertical lists** for ordered work (today's sessions, a week).
- **Cards for distinct objects, rows for repeated ones.** This matches the
  design guide's "one elevation system" rule.
- **Segmented controls** only switch parallel views of the same content
  (Week / Month, Recap / Next). They are not navigation.
- **Spacing:** roughly 24–32 px between sections and 8–12 px inside them.
  Inset grouped lists for settings and facts; edge-to-edge rows for primary
  lists.

---

## 4. Interaction: making it feel touchable

### The canon

| Gesture | Use for | Always pair with |
|---|---|---|
| Tap | Open, select | — |
| Hold to complete | Completing work (our 480 ms `CompletionToggle` hold) | Progress fill, haptic on commit, undo |
| Long-press | Context menu: pin, move, share, edit | A visible "more" button where the menu matters |
| Swipe a row | One or two frequent actions (complete, move, pin) | The same actions in the detail or menu |
| Drag | Reschedule, reorder | A Move button and a draft bar (Save / Cancel) |
| Edge swipe | Back | Back button |
| Drag a sheet | Resize, dismiss | Grabber and close button |
| Scrub a chart | Read any point | Value readout above the chart, not under the finger; arrow keys |
| Pull down | Refresh, or expand a week strip into a month | A chevron button |
| Pinch / semantic zoom | Year → month → week on a heatmap | A segmented control with the same levels |
| Swipe a card deck | One-at-a-time decisions | Buttons under the deck |

Every gesture has a visible equivalent. Gestures are accelerators, not the
only path; this is both an accessibility requirement and how people
discover them.

### Feedback

- **Instant press state** on touch-down (scale to about 0.97 and a tint) so
  the interface never feels dead. Apple's fluid-interfaces guidance is that
  response starts immediately and animations stay interruptible.
- **Springs, not durations.** Default to critically damped springs; allow a
  small overshoot only for playful moments (a stamp landing). Rubber-band at
  the edges instead of stopping dead.
- **Haptics with meaning.** Apple's HIG maps selection changes to selection
  feedback, physical snaps and collisions to impact feedback, and task
  outcomes (success, warning, error) to notification feedback. For us:
  - a selection tick for pickers, segmented controls and chart scrubbing;
  - a light impact for completing a session (production today), a card
    snapping into place, or a sheet reaching a detent;
  - a success notification for bigger outcomes: saving a plan, finishing a
    week's cadence, finishing a goal;
  - a warning notification before discarding a draft.
  Haptics stay optional and follow Reduce Motion.
- **Celebrate in proportion.** A session gets a stamp and a tick; a week gets
  a short burst; a finished goal gets a medal moment. A celebration never
  blocks the next action.

### Thumb reach

Steven Hoober's field observations: 49% of people hold the phone in one hand,
36% cradle it and 15% use two hands, and people shift grip constantly.
Touch is most accurate in the center of the screen (about 7 mm) and least
accurate in the corners (about 12 mm). The popular "thumb zone" heat map is
too simple; what matters is that **frequent actions sit in the lower-middle
band and rare or destructive actions sit at the top corners.**

- Primary actions: bottom center (a center action, the Now bar, sheet
  buttons).
- Frequent controls: the lower two-thirds.
- Rare actions: top corners (settings, share, close on full-screen flows).
- Minimum target 44 × 44 pt; the visual can be smaller than the hit area.

---

## 5. Charts and visuals on a phone

### When a chart earns its place

Apple's charts guidance (WWDC22) names three reasons to chart: showing
**history or a prediction**, showing **part of a whole or progress toward a
goal**, and **comparing** values. If the question is a single number, show
the number. If it is two numbers, write the comparison as a sentence. Chart
only when the *shape* is the answer.

### Goalmaxxing questions → visuals

| Question | Glance (no axes) | Drill (interactive) | Lives in |
|---|---|---|---|
| Did I do today's work? | **A number and a list** ("1 of 4 · 3 left"), not a chart | The day's sessions | Agenda |
| Am I on pace this week? | Ring or pips (7 of 17) | Per-goal contribution bars | Agenda, Growth |
| Is this goal working? | Mini weekly bars or a sparkline | Weekly bars with a target line, Week / Month / 6 Months, tap a bar for its sessions | Goal detail |
| How consistent am I? | An 8–16 week heatmap strip | Year heatmap with semantic zoom; tap a day | Growth |
| Where is my effort going? | Category-stacked weekly bars | Tap a bar for that day's breakdown | Growth |
| Am I improving? | Arrow + sentence ("6.1 a week, up from 5.4") | Trend line with scrub and range | Growth |
| How close is the finish? | Cumulative progress profile | Press-and-hold scrub with milestone markers | Goal detail |
| How is my partner doing? | A two-color shared bar | Contribution list | Community |
| What are my records? | Numbers with context | Record history | Growth |

### Rules

1. **Lead with the takeaway.** A one-line headline above every chart says
   what it shows ("Deep work carried your week"). Screen readers announce it.
2. **Preview small, interact one level down.** Previews have no axes or
   gridlines, highlight the latest value, and use one color plus muted.
3. **Keep the shape across levels.** The tile, the detail and the deep dive
   draw the same marks in the same colors, so the drill feels like zooming
   in rather than changing subject.
4. **Readout above, not under the finger.** While scrubbing, show the value
   in the chart header; the finger covers the point. Tick a selection haptic
   per data point.
5. **Range is a segmented control** above the chart (W / M / 6M / Y).
6. **Tap a bar to select it** and list what is inside that bucket below the
   chart.
7. **Bars start at zero. No dual axes. Pie only for two or three parts;**
   prefer a ring for one part of a whole.
8. **Label the extremes and the current value only.** Three gridlines at
   most.
9. **Animate on data change, not on scroll.** Respect Reduce Motion.
10. **Accessible by default.** A summary label for the whole chart, keyboard
    or VoiceOver stepping through points, and audio graphs on iOS.

### Libraries

| Need | Web prototype | Expo |
|---|---|---|
| Static previews (rings, sparklines, mini bars, heatmaps) | Small SVG primitives in `src/features/ux-mobile/kit/charts.tsx` | `react-native-svg` (already a dependency) |
| Scrubbable, gesture-driven charts | The same primitives with pointer and keyboard scrubbing | Victory Native XL (Skia + Reanimated + Gesture Handler; needs a development build) |
| Quick simple charts | — | react-native-gifted-charts (SVG; works in Expo Go; weaker for big data and scrubbing) |

Do not embed a web chart library in a WebView: scroll performance, theming
and gestures all suffer.

---

## 6. Engagement without dark patterns

The design guide's anti-patterns still hold: streak guilt, infinite feeds,
surprise notifications, hidden exits, preselected sharing, motion that
competes with the task, and dashboards that open on charts instead of the
next action. The reference apps show healthier versions of the same
mechanics:

| Mechanic | Healthy version | Source |
|---|---|---|
| Streaks | Count the cadence period (weeks), restore when late data arrives, never reset with shame | Strava weekly streaks |
| Social | Co-op first: a shared goal with one partner, two-color progress, preset nudges | Duolingo Friends Quests |
| Acknowledgement | One-tap kudos or cheer; counts never become Home | Strava kudos |
| Recaps | Earned moments at the end of a week or month, as a story with a share card that is never preselected | Spotify Wrapped |
| Next step | One obvious next action, with the rest of the plan visible | Duolingo path |
| Status | A few numbers the product actually computes, each explained | Whoop dials |

Evidence behind these choices:

- **Fear-based streaks backfire.** Mobbin's study of 859 streak designs found
  streaks almost always count days, not progress; when a fear-based streak
  breaks it "often takes the original motivation with it", and missing one
  day barely affects habit formation.
  ([Mobbin](https://mobbin.com/blog/streaks-are-about-losing-a-study-of-859-streak-designs))
- **Kudos changes behavior.** Receiving kudos made Strava runners run more and
  more often, and people drifted toward the habits of the friends they gave
  kudos to. ([Franken et al., Social Networks 2022](https://doi.org/10.1016/j.socnet.2022.10.001))
- **Competition is not the enemy, opt-in competition is a tool.** In the STEP
  UP trial, competition raised daily steps the most (+920, against +689 for
  support and +637 for collaboration) and was the only arm still ahead at
  follow-up. Co-op stays the default; a small, opt-in board one level down
  is earned. ([Patel et al., JAMA Internal Medicine 2019](https://jamanetwork.com/journals/jamainternalmedicine/fullarticle/2749761))
- **Consistency boards beat speed boards for a habit app.** Strava's Local
  Legend goes to whoever completes a segment most often in 90 days,
  "regardless of pace". ([Strava](https://support.strava.com/en-us/articles/15401751-local-legends))
- **Give people a head start, honestly.** A loyalty card with two of ten
  stamps pre-filled was completed 34% of the time against 19% for a blank
  card of eight. A goal's first milestone or week can start visibly begun.
  ([Nunes and Drèze 2006](https://doi.org/10.1086/500480))
- **Vocabulary and restraint.** Mobbin's study of 2,108 dashboards: name the
  accomplishment (rings, streak, readiness), answer "so what" before the
  chart, and leave things out (Revolut's home is a balance and three
  buttons). ([Mobbin](https://mobbin.com/blog/what-good-dashboard-design-looks-like))
- **Avoid dark patterns.** Confirm-shaming, nagging and obstruction are named
  in the FTC's staff report. ([FTC](https://www.ftc.gov/reports/bringing-dark-patterns-light))

Product truth stays non-negotiable: every number in every concept is one the
product computes (sessions, cadence progress, Goal score, weekly streak,
records, XP and level, challenge metrics). Recover is replanning, not a
missed badge.

---

## 7. Resources for ongoing research

### Pattern libraries

| Resource | What it is | How to use it here |
|---|---|---|
| **[Mobbin](https://mobbin.com)** | The largest library of real, shipped app screens and flows (620k+ screens and 153k+ flows by its own count), searchable by app, screen type, UI element and flow; paid plans add collections and an MCP server | Build a collection per concept below; compare flows, not single screens |
| **[Page Flows](https://pageflows.com)** | Recorded end-to-end flows (Screenlane merged into it in 2024) | Watch onboarding, logging and creation flows in motion |
| **[Refero](https://refero.design)** | Searchable web and iOS screens with strong filtering | Cross-check Mobbin results |
| **[ScreensDesign](https://screensdesign.com)** | iOS screens and recorded videos with app metrics | Motion and transitions |
| **[UI-Patterns](https://ui-patterns.com)** | Pattern write-ups (its Streak Counter entry documents Strava's weekly streak) | The rationale for a pattern, not pixels |
| **[Laws of UX](https://lawsofux.com)** | Named heuristics (Fitts, Hick, Jakob) | Shared vocabulary for reviews |
| **[Apple Design Resources](https://developer.apple.com/design/resources/)**, **[Material 3](https://m3.material.io)** | Official component kits | Native component anatomy |
| Dribbble, Behance | Concepts, mostly unshipped | Inspiration only; never evidence |

### Mobbin searches to run per concept

Mobbin's library needs an account, so it was not opened for this study. These
are the collections to build next, not results:

| Concept | Apps and flows |
|---|---|
| Path | Duolingo: Learn path, node popover, Friends Quest, Quests |
| Dials | Whoop: home dials, dial deep dive, dashboard edit, + menu |
| Record | Strava: Record flow, save summary, You → Progress, kudos |
| Shelves | Spotify: Home shortcuts, Library filters and pins, Now Playing, Wrapped |
| Terrain | AllTrails, Apple Maps, Find My: map + sheet, pin → sheet, elevation profile |
| Itinerary | Airbnb: search expansion, top tabs, Trips, Messages |
| Bento | Apple Fitness and Health: Summary, Edit Summary, Trends, Sharing |
| Wallet | Apple Wallet: pass stack and pass detail; Apple Card: weekly activity |
| Deck | Instagram Stories, Tinder, BeReal: deck gestures, story viewer |
| Timeline | Structured, Fantastical, Things 3, Apple Calendar: week strip, timeline drag, swipe actions |

### Design writing worth reading

- WWDC22: *Design app experiences with charts* — when to chart, preview →
  detail, consistency across levels.
- WWDC18: *Designing Fluid Interfaces* — instant response, interruptible
  springs.
- WWDC24: *Enhance your UI animations and transitions* — zoom transitions.
- WWDC23: *Design dynamic Live Activities*.
- NN/g: *Bottom Sheets* and *Basic Patterns for Mobile Navigation*.
- Steven Hoober: *How Do Users Really Hold Mobile Devices?* and his
  follow-ups on touch accuracy.
- Google's Material 3 Expressive research (46 studies, 18,000+
  participants; key elements found up to 4× faster).

### Open-source building blocks for Expo

| Need | Library |
|---|---|
| Native tab bar (Liquid Glass, minimize on scroll, scroll-to-top) | `expo-router/unstable-native-tabs` (SDK 54+) |
| Per-tab stacks and large titles | Expo Router nested `Stack` with `headerLargeTitle` |
| Sheets with detents | `@gorhom/bottom-sheet` (installed) or native form sheets with allowed detents |
| Gestures and physics | `react-native-gesture-handler`, `react-native-reanimated` (both installed) |
| Swipe rows | Gesture Handler's `ReanimatedSwipeable` |
| Context menus and link previews | Expo Router link previews and menus (iOS), or `zeego` |
| Haptics | `expo-haptics` (installed): selection, impact, notification |
| Long lists | `@shopify/flash-list` (installed) |
| Charts | `react-native-svg` previews; Victory Native XL for scrubbing |
| Celebrations | Rive or Lottie |
| Widgets and Live Activities | WidgetKit targets via `@bacons/apple-targets` |

---

## 8. Principles

Twelve rules. Each has a test you can apply to a screen.

1. **Design the hundredth open, one-handed.** The first viewport answers
   "what should I do now?" and the primary action sits in the lower-middle
   band. *Test: can you complete the next session with one thumb within two
   seconds of opening?*
2. **Tabs are places, and each keeps its stack.** Three to five
   destinations; actions live in a center action, the content or a toolbar.
   Re-tapping a tab pops to root, then scrolls to top. *Test: switch tabs
   mid-drill and come back; are you where you left?*
3. **Glance → card → detail → deep dive.** *Test: is any fact more than three
   taps from a tab root?*
4. **Every object is a door.** If it shows a fact, touching it explains or
   acts on that fact. *Test: tap everything; does anything do nothing?*
5. **Pick the container by the job.** Push to go deeper, a sheet for a task
   in context, full screen for a focused flow, zoom when the object becomes
   the page. *Test: does any dialog sit in the middle of the screen?*
6. **Direct manipulation beats forms, and every gesture has a button.**
   *Test: can every gesture also be done with a visible control?*
7. **Feedback is instant, physical and proportional.** *Test: does every
   touch change something within 100 ms, and does finishing a week feel
   different from ticking one session?*
8. **Charts are earned: number first, preview second, interactive third.**
   *Test: does every chart have a takeaway sentence and the same shape at
   every level?*
9. **One screen, one question; sections in order of urgency.** *Test: read
   only the section titles; do they tell the story of the screen?*
10. **Content is the layer; chrome recedes.** *Test: how much of the first
    viewport is chrome?*
11. **State survives and recovers.** Draft vs saved is explicit, undo is one
    tap away, and recovery is replanning, not shame. *Test: background the
    app mid-edit; what is lost?*
12. **Extend beyond the app.** Widgets, Live Activities and notification
    actions use the same hierarchy and open at the right place. *Test: can
    today's next session be seen and completed without opening the app?*

### Platform numbers behind the rules

- **Tabs:** three to five destinations with 1–2 word labels; never swipe
  between tabs; re-selecting the active tab returns to its root and top;
  each tab either preserves or resets its state, and frequent switching
  calls for preserving.
  ([Material: Navigation bar](https://m3.material.io/components/navigation-bar/guidelines),
  [HIG: Tab bars](https://developer.apple.com/design/human-interface-guidelines/tab-bars))
- **Targets:** 44 × 44 pt default on iOS (28 pt minimum), 48 × 48 dp on
  Android, and at least 24 × 24 CSS px (or equivalent spacing) for WCAG 2.2
  AA. ([HIG: Accessibility](https://developer.apple.com/design/human-interface-guidelines/accessibility),
  [WCAG 2.5.8](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html))
- **Large titles collapse** into the navigation bar on scroll, so the title
  tells you where you are at rest and content gets the room while reading.
- **Shelves for things you browse, lists for things you do.** A shelf shows
  a peek of the next item and is never the only path to an item.
- **Empty and loading states teach.** Skeletons in the shape of the content;
  an empty state offers its first action.
- **Motion explains where things went:** pushes slide from the trailing edge,
  sheets rise, a tapped card grows into its page; Reduce Motion swaps slides
  for fades.
- **Do not reuse Activity rings.** Apple reserves the three-ring element for
  Move, Exercise and Stand; use one ring per goal or pips, never three
  concentric rings. ([HIG: Activity rings](https://developer.apple.com/design/human-interface-guidelines/activity-rings))
- **Charts:** keep a small chart and its expanded version in the same style,
  colors and marks; never rely on hover tooltips, which do not exist on
  touch. ([HIG: Charting data](https://developer.apple.com/design/human-interface-guidelines/charting-data),
  [Horak et al. 2021](https://doi.org/10.1201/9781003090823-2))

---

## 9. The ten concepts

Every concept uses the same seeded Thursday (22 October 2026, 7:10 AM) so
differences are structural, not data: Deep work done at 6:30, Tempo run at
7:30 (1 of 3 this week), Launch notes due at 11:00, Read at 9:30 PM,
Strength slipped on Tuesday and waiting for review, partner Maya, the
Sunrise Crew team, challenges and a fall season leaderboard. Completion uses
the production hold; moves and let-gos are staged behind a Save bar; the
daily check-in is a non-blocking prompt that opens Recap and Next; Coach
opens as a sheet; the avatar opens profile and settings.

| # | Concept | Inspired by | Big idea | Nav chrome | Primary nesting |
|---|---|---|---|---|---|
| 01 | **Path** | Duolingo | The week is a path with one glowing next step | Tab bar + status chips that open in place | Node popover; goal guidebook push |
| 02 | **Dials** | Whoop | Three trusted numbers, each a door | Tab bar with a center + action | Dial → deep dive push; editable dashboard |
| 03 | **Record** | Strava | Do it, then see it land in your story | Tab bar with a center Log | Full-screen log flow; chart → week → session |
| 04 | **Shelves** | Spotify | Resume first; the next session always in reach | Tab bar + Now bar accessory | Now bar → Now view; library pins; recap stories |
| 05 | **Terrain** | AllTrails, Maps | The month is a canvas; the sheet moves you through it | Floating title + persistent sheet | Canvas tap retargets the sheet; trail profile scrub |
| 06 | **Itinerary** | Airbnb | Your week as a trip: now, next, later | Tab bar + search pill | Pill → full-screen creation flow; card → detail with bottom bar |
| 07 | **Bento** | Apple Fitness, Health | A summary of tiles, each opening its own story | Large title + edit mode | Tile zooms into detail; long-press menus |
| 08 | **Deck** | Stories, Tinder | One card at a time, a gesture per decision | Tab bar + progress row | Swipe deck; flip cards; story viewer |
| 09 | **Timeline** | Structured, Fantastical, Things | Time is the layout; drag to plan, pull to zoom out | Collapsing title + week strip | Week strip → month; drag blocks into a draft |
| 10 | **Wallet** | Apple Wallet, Apple Card | Goals are cards you carry; tap one and it comes forward | Tab bar | Card stack expands; pass stubs; category-stacked bars |

### 01 · Path (Duolingo)

- **Agenda:** a winding path of the week's sessions in day bands (Today,
  Tomorrow, Weekend). The next open session is large with a bobbing "Next"
  bubble; tapping any node opens a popover card with the hold control.
  Strength's missed Tuesday node is an amber detour you can reroute (staged,
  then Save). A trophy node ends the week and opens the weekly recap.
- **Goals:** each goal is a unit band with its cadence and this week's dots;
  "Guidebook" pushes milestones as nodes on a vertical rope, coach tips and
  plan facts.
- **Growth:** level progress, a weekly-streak calendar (weeks, with restore),
  four records, achievements with tiered progress bars, and weekly XP bars
  you can tap.
- **Community:** a Duo quest with Maya (two-color bar, preset nudges), the
  season leaderboard one tap deeper, and challenges.
- **Top bar:** weekly streak, level and "3 left" chips that open dropdown
  panels in place.
- **Risk:** linear paths fight reordering. The path must show order without
  locking it.

### 02 · Dials (Whoop)

- **Agenda:** three dials — Today (1 of 4), Week (7 of 17), Goal score
  (412, +16) — each a door to a deep dive with an explanation, contributors
  and a W / M / 6M trend you can scrub. Directly under the dials: Next up
  with the hold control, the day list, the review row and an editable
  dashboard.
- **Goals:** goals as metric rows (cadence, pips, an eight-week sparkline) →
  a goal deep dive with weekly bars against the target line.
- **Growth:** trend tiles, each a sentence plus a mini chart, pushing a full
  chart.
- **Community:** the team as a row of member rings, the team target,
  challenges and the leaderboard.
- **Center +:** an action sheet for Log a session, New goal, Check in and Ask
  coach.
- **Risk:** this is Direction C's shape. It only works if the dials stay
  compact and the next action stays in the first viewport.

### 03 · Record (Strava)

- **Center Log:** a full-screen flow: pick today's session → optional timer →
  done → a summary with "Share to Community" off by default.
- **Agenda:** a week summary line, today's sessions, the review card, then
  coming up.
- **Goals:** goal cards with three stats and mini weekly bars → goal detail
  with weekly splits and best efforts.
- **Growth:** "You" with Progress (weekly bars with range chips; tap a bar to
  list that week, tap a session for detail), the weekly-streak calendar and
  a trophy case.
- **Community:** a feed of partner and team activity cards with kudos, and
  challenges as a segment. The feed lives here, never on Agenda.
- **Risk:** feeds grow. Cap it to people you chose and the last seven days.

### 04 · Shelves (Spotify)

- **Now bar:** the next session docked above the tab bar on every tab, with
  the hold control. Tap to expand into a full Now view (category art,
  this-week progress, up-next queue, coach tip); swipe down to collapse.
- **Agenda:** a greeting, category chips, a 2 × 3 grid of "jump back in"
  goals, and shelves for Today, This week, Coach suggestions and Maya's
  week.
- **Goals:** a Library with chips (Goals, Tasks, Finished), sort, grid/list
  and up to four pins (swipe or long-press) → a goal page like a playlist,
  with sessions as tracks.
- **Growth:** a "Your week" story (tap through findings, share card at the
  end), top goals this month and a month heatmap.
- **Community:** "Blend" with Maya (days you both showed up, shared goals,
  cheer) and friend activity.
- **Risk:** the Now bar costs 64 pt of every screen. It must earn that by
  being the fastest completion path.

### 05 · Terrain (AllTrails, Maps)

- **Agenda:** the month fills the screen as a canvas of day cells with
  category dots; a persistent sheet (peek "Thursday · 3 left", half for the
  day, full for the week) floats over it. Tap a day to retarget the sheet.
  Strength's Tuesday cell is amber; the sheet offers day chips to move it.
- **Goals:** goal "trails" with effort chips and a cumulative progress
  profile; the trail page scrubs the profile with milestone waypoints.
- **Growth:** the heatmap as the canvas; tap a day and the sheet shows what
  happened.
- **Community:** the crew's week as a board; the sheet holds challenges and
  the leaderboard.
- **Risk:** the AllTrails complaint. Peek must be small and say something.

### 06 · Itinerary (Airbnb)

- **Agenda:** a "Happening now" hero (Tempo run in 20 minutes, hold to check
  in), then Today, Tomorrow and the weekend as time-ordered cards that push
  a detail page with a sticky bottom action bar.
- **Search pill:** "Plan something" expands into a full-screen stepped
  creation flow: what → how often → until when → review the card.
- **Goals:** category tabs with animated icons and listing-style goal cards
  (swipeable faces, a heart to pin) → a goal page with a sticky "Complete
  next" bar.
- **Growth:** your journey as month cards and finished goals as passport
  stamps → a month recap.
- **Community:** messages with Maya, the crew and challenge updates; threads
  carry inline cards with Cheer.
- **Risk:** rich cards are tall. A busy day needs a compact mode.

### 07 · Bento (Apple Fitness, Health)

- **Agenda:** a tile summary: Today ring (2 × 2), Next up (2 × 1), Week bars
  (2 × 1), Review, Coach, Maya and Check-in (1 × 1). Each tile zooms into its
  detail. Long-press for Move up, Move down and Hide; Edit Summary enters a
  jiggle mode with remove badges and an add gallery.
- **Goals:** goal tiles with a ring and a sparkline → detail with
  interactive weekly bars and milestones.
- **Growth:** trends (recent vs earlier comparison sentences), awards and
  records.
- **Community:** sharing tiles per person with their week ring, plus a
  challenge tile.
- **Risk:** the card-as-default-atom warning. Tiles are for different kinds
  of things; today's sessions stay a list inside the Today detail.

### 08 · Deck (Stories, Tinder)

- **Agenda:** today's open sessions as a deck. Swipe right to complete, left
  for "not now" (moves it to the back, no data change), or use the buttons
  under the deck (Not now, Move, Done). An empty deck shows "Day cleared"
  with tomorrow's first session. Strength's review arrives as the last card.
- **Goals:** a vertical pager of full-bleed goal covers; tap to flip to the
  back for facts.
- **Growth:** story rings (This week, October, Records, Medals) open a story
  viewer with tap zones and a progress row.
- **Community:** partner and crew moments as a deck: swipe right to cheer.
- **Risk:** it hides the shape of the day. Keep a progress row and a list
  toggle.

### 09 · Timeline (Structured, Fantastical, Things)

- **Agenda:** a collapsing "Thursday" title over a week strip; pull the
  strip down (or tap the chevron) to expand it into a month. The day is a
  time rail with a now line; Strength waits in a "Needs a time" tray. Move
  a block to change its time; changes collect in a "1 change · Save" bar.
- **Goals:** Things-style areas by category; rows with a weekly progress pie
  and swipe actions (complete next, move) → goal detail with schedule and
  milestones.
- **Growth:** a heatmap with semantic zoom (Year → Month → Day) and a
  segmented control for the same levels.
- **Community:** a shared day: your column next to Maya's.
- **Risk:** drag precision on small screens. Snap to 15 minutes and offer
  Move.

### 10 · Wallet (Apple Wallet, Apple Card)

- **Agenda:** the next session as a boarding pass (big time, perforated stub
  with the hold control), the rest of today as a collapsed pass stack that
  fans out on tap, and a "Rebook" pass for Strength.
- **Goals:** the wallet: a stack of goal cards in category colors; tap one
  and it comes forward with its back (this week, recent sessions, plan
  facts) while the rest tuck below.
- **Growth:** Apple Card-style weekly activity with category-stacked bars
  (tap a day for its breakdown), XP as rewards, and monthly statements.
- **Community:** a shared card with Maya, the crew card, and challenges as
  event passes.
- **Risk:** a stack hides all but one card. Keep a list toggle for many
  goals.

---

## 10. Comparison

Judgment scores from 1 (weak) to 5 (strong). "Build" is ease in Expo.

| Concept | Job in first viewport | Planning power | Glanceability | Healthy engagement | Discoverability | Build | Fits current locks |
|---|---|---|---|---|---|---|---|
| Path | 4 | 2 | 3 | 3 | 5 | 3 | 2 |
| Dials | 3 | 2 | 5 | 4 | 4 | 4 | 3 |
| Record | 4 | 2 | 3 | 3 | 5 | 4 | 3 |
| Shelves | 5 | 2 | 4 | 4 | 4 | 4 | 4 |
| Terrain | 4 | 5 | 4 | 5 | 3 | 3 | 5 |
| Itinerary | 5 | 3 | 4 | 4 | 4 | 4 | 3 |
| Bento | 3 | 2 | 5 | 4 | 3 | 3 | 3 |
| Deck | 5 | 1 | 2 | 3 | 2 | 3 | 2 |
| Timeline | 4 | 5 | 4 | 5 | 4 | 3 | 5 |
| Wallet | 4 | 2 | 4 | 4 | 3 | 3 | 4 |

---

## Proposal

### The app

| Surface | Choose | Why |
|---|---|---|
| **Agenda** | **Timeline + Terrain** | A native Spatial Plan: a week strip that pulls into a month canvas, a day time rail, a persistent sheet for the selected day, and Move into a Save bar. It evolves the Home lock instead of replacing it. |
| **Everywhere** | **Now bar** (Shelves) | The next session with the hold control as a bottom accessory on every tab; it expands into a Now view and mirrors the Live Activity. |
| **Goals** | **Wallet**, with Path's milestone rope inside the detail | Goal cards already have materials and medals; a stack that comes forward gives each goal a face and a back. A list toggle covers many goals. |
| **Growth** | **Dials** glance + **Record** drill | Three doors (week ring, Goal score, weekly streak) above interactive weekly bars (W / M / 6M, tap a week for its sessions), a heatmap with semantic zoom, records and medals. |
| **Community** | Path's **Duo quest** first, Record's **kudos** second | Co-op with two-color shared progress and preset nudges; acknowledgement is one tap; leaderboards are one level down. |
| **Check-in** | Prompt + sheet; a story layout for Recap on phones (option) | Keeps the overlay rules (Open / Skip, Recap / Next, no dimming). |
| **Coach** | Nav-bar button → medium sheet | Proposals stay visible and staged. |
| **New goal** | Goals nav bar and empty day slots → Itinerary's stepped flow | Creation is a focused full-screen flow, not a dialog. |
| **Outside the app** | A Today widget (ring + next session, interactive complete), a Live Activity for timed sessions, notification actions (Complete, Move to tonight) | Where the habit actually lives. |

### Phases

1. **Foundations.** Native tabs from one shared tab list (fixing the
   three-vs-four drift), per-tab stacks with large titles, a sheet system on
   `@gorhom/bottom-sheet` with detents, a haptics vocabulary (selection,
   impact, success, warning), press feedback and chart primitives.
2. **Agenda.** The Timeline + Terrain hybrid and the Now bar.
3. **Goals.** The Wallet stack and a goal detail with the milestone rope and
   drillable bars.
4. **Growth.** Glance doors, the weekly bars drill, the semantic-zoom
   heatmap, records and medals.
5. **Community.** The Duo quest, kudos, challenges and the leaderboard drill.
6. **OS surfaces.** Widget, Live Activity and notification actions.

### For the web app on phones

Adopt what is cheap and portable: sheets with detents and drag, per-tab
state and scroll preservation, press states, the four-level ladder and the
chart rules. Leave Live Activities, widgets and native tabs to Expo.

### Agreement and divergence with earlier studies

Agrees with the navigation reorganization, the application design guide and
the destination, profile and first-principles studies: four tabs with the
avatar as a button, social as accountability rather than a feed, cards for
distinct objects, Growth owning progress, and the check-in as an overlay.

Diverges on purpose: pushes inside each tab instead of one long page or a
dialog; real sheets with detents instead of dialogs; a glance → deep dive
drill for Growth instead of stacked sections; kudos woven into session
completion and goal detail (the reaction kinds already exist in data); a
bounded team room that ends; and opt-in competition one level down rather
than none.

### Decisions this needs

- Agenda: the Timeline + Terrain hybrid, or one of them alone?
- Is a persistent Now bar worth 64 pt on every screen?
- Goals as a Wallet stack, as tiles (Bento), or as rows (Dials)?
- A center action (Record, Dials), or none?
- Is the co-op quest the default Community view?

---

## References

- Airbnb: [2025 Summer Release](https://news.airbnb.com/airbnb-2025-summer-release/).
- Duolingo: [The new learning path](https://blog.duolingo.com/new-duolingo-home-screen-design/) · [How Duolingo reignited user growth (Jorge Mazal)](https://www.lennysnewsletter.com/p/how-duolingo-reignited-user-growth).
- Strava: [Layout overhaul, Velo 2021](https://velo.outsideonline.com/road/road-racing/strava-overhauls-app-layout-with-new-groups-you-and-maps-sections/) · [Local Legends](https://support.strava.com/en-us/articles/15401751-local-legends) · [Kudos make you run! (Franken et al.)](https://doi.org/10.1016/j.socnet.2022.10.001).
- Spotify: [Create button, 2025](https://newsroom.spotify.com/2025-05-07/experience-a-new-dimension-of-music-discovery-with-more-controls-and-enhanced-tools/) · [Create can be hidden](https://9to5google.com/2025/08/01/spotify-update-remove-create-button/).
- Whoop: [The Home screen](https://www.whoop.com/us/en/thelocker/the-all-new-whoop-home-screen/).
- AllTrails: [Map-based discovery case study (Emmi Laakso)](https://emmilaakso.com/alltrails-map-based-discovery/).
- Oura: [Today, Vitals, My Health](https://ouraring.com/blog/new-oura-app-experience/) · [2025 design](https://ouraring.com/blog/new-app-design/).
- Mobbin: [859 streak designs](https://mobbin.com/blog/streaks-are-about-losing-a-study-of-859-streak-designs) · [2,108 dashboards](https://mobbin.com/blog/what-good-dashboard-design-looks-like).
- Apple HIG: [Sheets](https://developer.apple.com/design/human-interface-guidelines/sheets) · [Charting data](https://developer.apple.com/design/human-interface-guidelines/charting-data) · [Activity rings](https://developer.apple.com/design/human-interface-guidelines/activity-rings) · [Gestures](https://developer.apple.com/design/human-interface-guidelines/gestures) · [Accessibility](https://developer.apple.com/design/human-interface-guidelines/accessibility).
- Material 3: [Navigation bar](https://m3.material.io/components/navigation-bar/guidelines). W3C: [WCAG 2.5.8 Target Size](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html).
- Steven Hoober: [Design for Fingers, Touch and People, Part 3](https://www.uxmatters.com/mt/archives/2017/07/design-for-fingers-touch-and-people-part-3.php).
- Charts: [Tufte, Sparkline theory and practice](https://www.edwardtufte.com/notebook/sparkline-theory-and-practice-edward-tufte/) · [Horak et al., Responsive Visualization Design for Mobile Devices](https://doi.org/10.1201/9781003090823-2).
- Behavior: [STEP UP trial](https://jamanetwork.com/journals/jamainternalmedicine/fullarticle/2749761) · [Endowed progress](https://doi.org/10.1086/500480) · [FTC, Bringing Dark Patterns to Light](https://www.ftc.gov/reports/bringing-dark-patterns-light).
- Duolingo: [Friends Quests](https://blog.duolingo.com/friends-quests/) · [Best social features](https://blog.duolingo.com/friends-social-features/).
- Strava: [Streaks on Strava](https://support.strava.com/en-us/articles/15401580-streaks-on-strava) · [Streak Counter pattern](https://ui-patterns.com/patterns/StreakCounter).
- Spotify: [Your 2020 Wrapped design case study](https://hegeman.co/project/spotify-your-2020-wrapped/) · [Wrapped 2023 animation](https://engineering.atspotify.com/2024/01/exploring-the-animation-landscape-of-2023-wrapped) · [Wrapped 2025 with Rive](https://rive.app/blog/spotify-used-rive-for-spotify-wrapped-2025).
- Apple: [Fitness summary](https://support.apple.com/guide/iphone/see-your-activity-summary-iph4c34a8a95/ios) · [Design app experiences with charts (WWDC22)](https://developer.apple.com/videos/play/wwdc2022/110342/) · [Designing Fluid Interfaces (WWDC18)](https://developer.apple.com/videos/play/wwdc2018/803/) · [Enhance your UI animations and transitions (WWDC24)](https://developer.apple.com/videos/play/wwdc2024/10145/) · [Design dynamic Live Activities (WWDC23)](https://developer.apple.com/videos/play/wwdc2023/10194/) · [HIG: Tab bars](https://developer.apple.com/design/human-interface-guidelines/tab-bars) · [HIG: Playing haptics](https://developer.apple.com/design/human-interface-guidelines/playing-haptics) · [HIG: Widgets](https://developer.apple.com/design/human-interface-guidelines/widgets).
- NN/g: [Bottom Sheets](https://www.nngroup.com/articles/bottom-sheet/) · [Basic Patterns for Mobile Navigation](https://www.nngroup.com/articles/mobile-navigation-patterns/).
- Steven Hoober: [How Do Users Really Hold Mobile Devices?](https://www.uxmatters.com/mt/archives/2013/02/how-do-users-really-hold-mobile-devices.php)
- Google Design: [Expressive Material Design research](https://design.google/library/expressive-material-design-google-research).
- Expo: [Native tabs](https://docs.expo.dev/router/advanced/native-tabs/) · [Expo UI](https://docs.expo.dev/versions/latest/sdk/ui/).
- Charts for React Native: [Victory Native XL](https://github.com/FormidableLabs/victory-native-xl) · [Which library, and how](https://www.shipnative.dev/blog/react-native-charts).
- Related studies: `goalmaxxing-application-design-guide.md` (Directions A–D, platform canon), `goalmaxxing-day-work-study.md`, `goalmaxxing-recovery-study.md`, `goalmaxxing-profile-study.md`, `goalmaxxing-medals-study.md`.
