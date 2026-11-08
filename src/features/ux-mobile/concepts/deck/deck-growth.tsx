"use client";

import { useState } from "react";
import { Award, CalendarDays, Sparkles, Trophy, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { MedalList, RecordGrid } from "@/features/ux-mobile/kit/achievements";
import { formatNumber, ProfileButton } from "@/features/ux-mobile/kit/blocks";
import { Bars, SegmentBar } from "@/features/ux-mobile/kit/charts";
import { categorySegments } from "@/features/ux-mobile/kit/color";
import { useMobileNav } from "@/features/ux-mobile/kit/nav-context";
import { ProgressBar, Section } from "@/features/ux-mobile/kit/primitives";
import { Screen } from "@/features/ux-mobile/kit/screen";
import { StoryViewer, weekStory, type StorySlide } from "@/features/ux-mobile/kit/story";
import { formatDate, weekOfLabel } from "@/features/ux-mobile/format";
import { medalProgress, monthSummary, records, weeklyTotals, type StudyState } from "@/features/ux-mobile/model";
import { STUDY_MEDALS, STUDY_TODAY } from "@/features/ux-mobile/seed";
import { useStudy } from "@/features/ux-mobile/study-state";

const MONTH_START = `${STUDY_TODAY.slice(0, 7)}-01`;

interface DeckStory {
  id: string;
  title: string;
  icon: LucideIcon;
  slides: StorySlide[];
}

function monthSlides(state: StudyState): StorySlide[] {
  const month = monthSummary(state, MONTH_START);
  const name = formatDate(MONTH_START, "MMMM");
  const top = month.goals[0];
  const segments = categorySegments(month.byCategory);
  return [
    {
      key: "done",
      eyebrow: `${name} so far`,
      title: `${month.done} sessions`,
      detail: `On ${month.activeDays} different days.`,
    },
    {
      key: "top",
      eyebrow: "Most sessions",
      title: top.goal.title,
      detail: `${top.count} sessions this month.`,
    },
    {
      key: "mix",
      eyebrow: "Where the time went",
      title: `${segments.length} areas`,
      detail: "Each color is one area of your life.",
      visual: <SegmentBar segments={segments} height={14} label={`${name} by area`} />,
    },
  ];
}

function recordSlides(state: StudyState): StorySlide[] {
  const stats = records(state);
  return [
    {
      key: "streak",
      eyebrow: "Longest streak",
      title: `${stats.bestStreakDays} days`,
      detail: `You are on day ${stats.currentStreakDays} of the current one.`,
    },
    {
      key: "week",
      eyebrow: "Best week",
      title: `${stats.bestWeekPct}%`,
      detail: "Of the plan, done.",
    },
    {
      key: "lifetime",
      eyebrow: "All time",
      title: `${formatNumber(stats.lifetimeSessions)} sessions`,
      detail: `${stats.goalsFinished} goals finished along the way.`,
    },
  ];
}

function medalSlides(state: StudyState): StorySlide[] {
  const earned = STUDY_MEDALS.flatMap((medal): StorySlide[] =>
    medal.earnedOn
      ? [{ key: medal.id, eyebrow: `Earned ${formatDate(medal.earnedOn, "MMM d")}`, title: medal.label, detail: medal.detail }]
      : []
  );
  const closest = STUDY_MEDALS.flatMap((medal) => {
    const progress = medalProgress(state, medal);
    return progress && !medal.earnedOn ? [{ medal, ...progress }] : [];
  }).sort((left, right) => right.value / right.target - left.value / left.target)[0];
  if (!closest) return earned;
  return [
    ...earned,
    {
      key: "next",
      eyebrow: "Closest next",
      title: closest.medal.label,
      detail: `${formatNumber(Math.min(closest.value, closest.target))} of ${formatNumber(closest.target)}`,
      visual: (
        <ProgressBar
          value={closest.value}
          target={closest.target}
          color="currentColor"
          label={`${closest.medal.label} progress`}
          className="h-2 bg-primary-foreground/25"
        />
      ),
    },
  ];
}

function deckStories(state: StudyState): DeckStory[] {
  return [
    { id: "week", title: "This week", icon: Sparkles, slides: weekStory(state) },
    { id: "month", title: formatDate(MONTH_START, "MMMM"), icon: CalendarDays, slides: monthSlides(state) },
    { id: "records", title: "Records", icon: Trophy, slides: recordSlides(state) },
    { id: "medals", title: "Medals", icon: Award, slides: medalSlides(state) },
  ];
}

/** Unseen stories wear a ring; seen ones go quiet. */
function StoryRings({ seen, onSeen }: { seen: string[]; onSeen: (id: string) => void }) {
  const { state } = useStudy();
  const nav = useMobileNav();
  return (
    <div role="group" aria-label="Stories" className="flex gap-4 overflow-x-auto px-4 pb-1 pt-2 [scrollbar-width:none]">
      {deckStories(state).map((story) => {
        const viewed = seen.includes(story.id);
        const Icon = story.icon;
        return (
          <button
            key={story.id}
            type="button"
            aria-label={`${story.title} story${viewed ? ", seen" : ""}`}
            onClick={() => {
              onSeen(story.id);
              nav.present("story", { id: story.id });
            }}
            className="mx-press flex w-[70px] shrink-0 flex-col items-center gap-1.5"
          >
            <span
              className={cn(
                "grid size-[62px] place-items-center rounded-full bg-card ring-offset-2 ring-offset-page",
                viewed ? "text-muted-foreground ring-2 ring-border" : "ring-[3px] ring-primary"
              )}
            >
              <Icon className="size-7" aria-hidden />
            </span>
            <span className={cn("max-w-full truncate text-[12px]", viewed && "text-muted-foreground")}>{story.title}</span>
          </button>
        );
      })}
    </div>
  );
}

/** Stories first, then the week-by-week record and the shelf of medals. */
export function DeckGrowth({ seen, onSeen }: { seen: string[]; onSeen: (id: string) => void }) {
  const { state } = useStudy();
  const weeks = weeklyTotals(state, 12);
  const [picked, setPicked] = useState(weeks[weeks.length - 1].weekStart);
  const week = weeks.find((item) => item.weekStart === picked) ?? weeks[weeks.length - 1];

  return (
    <Screen title="Growth" large trailing={<ProfileButton />}>
      <StoryRings seen={seen} onSeen={onSeen} />
      <Section title="Weeks">
        <div className="mx-4 rounded-[22px] bg-card p-4">
          <div aria-live="polite">
            <div className="text-[13px] text-muted-foreground">{weekOfLabel(week.weekStart)}</div>
            <div className="type-stat text-[24px] tabular-nums">
              {week.done} <span className="text-[15px] text-muted-foreground">of {week.planned} done</span>
            </div>
          </div>
          <Bars
            className="mt-3"
            data={weeks.map((item) => ({
              key: item.weekStart,
              label: formatDate(item.weekStart, "d"),
              value: item.done,
              target: item.planned,
              ariaLabel: `${weekOfLabel(item.weekStart)}: ${item.done} of ${item.planned}`,
            }))}
            selected={picked}
            onSelect={setPicked}
          />
        </div>
      </Section>
      <Section title="Records">
        <RecordGrid />
      </Section>
      <Section title="Medals">
        <MedalList />
      </Section>
    </Screen>
  );
}

/** One story after another: Next on a story's last slide opens the next story. */
export function DeckStoryViewer({ initialId, onSeen }: { initialId: string; onSeen: (id: string) => void }) {
  const { state } = useStudy();
  const nav = useMobileNav();
  const stories = deckStories(state);
  const [index, setIndex] = useState(Math.max(0, stories.findIndex((story) => story.id === initialId)));
  const story = stories[index];
  const go = (next: number) => {
    onSeen(stories[next].id);
    setIndex(next);
  };

  return (
    <StoryViewer
      key={story.id}
      label={`${story.title} story`}
      title={story.title}
      slides={story.slides}
      autoAdvance
      onClose={nav.dismiss}
      onFinish={() => (index + 1 < stories.length ? go(index + 1) : nav.dismiss())}
      onRewind={index > 0 ? () => go(index - 1) : undefined}
    />
  );
}
