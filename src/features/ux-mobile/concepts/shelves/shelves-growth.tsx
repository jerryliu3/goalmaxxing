"use client";

import { useState } from "react";
import { Play, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { ProfileButton } from "@/features/ux-mobile/kit/blocks";
import { Heatmap } from "@/features/ux-mobile/kit/charts";
import { useMobileNav } from "@/features/ux-mobile/kit/nav-context";
import { GoalGlyph, IconButton, ListGroup, ListRow, PrimaryButton, Section } from "@/features/ux-mobile/kit/primitives";
import { Screen } from "@/features/ux-mobile/kit/screen";
import { daysBetween, formatDate, WEEK_DATES } from "@/features/ux-mobile/format";
import {
  daySessions,
  goalCountsSince,
  heatmapWeeks,
  records,
  WEEKDAY_LETTER,
  weekProgress,
  type StudyState,
} from "@/features/ux-mobile/model";
import { STUDY_TODAY, STUDY_WEEK_START } from "@/features/ux-mobile/seed";
import { useStudy } from "@/features/ux-mobile/study-state";

const MONTH_START = "2026-10-01";

interface StorySlide {
  key: string;
  eyebrow: string;
  title: string;
  detail: string;
}

/** The findings a weekly story taps through; the share card comes last. */
function weekStory(state: StudyState): StorySlide[] {
  const week = weekProgress(state);
  const top = goalCountsSince(state, STUDY_WEEK_START)[0];
  const best = WEEK_DATES.filter((date) => date <= STUDY_TODAY)
    .map((date) => ({ date, done: daySessions(state, date).filter((session) => session.done).length }))
    .reduce((left, right) => (right.done > left.done ? right : left));
  const stats = records(state);
  const daysLeft = daysBetween(STUDY_TODAY, WEEK_DATES[6]);
  return [
    {
      key: "week",
      eyebrow: "This week so far",
      title: `${week.done} sessions`,
      detail: `Of ${week.planned} planned, with ${daysLeft} days to go.`,
    },
    {
      key: "top",
      eyebrow: "Your top goal",
      title: top ? top.goal.title : "Nothing yet",
      detail: top ? `${top.count} sessions since Monday.` : "Finish a session to start the week.",
    },
    {
      key: "best",
      eyebrow: "Your best day",
      title: formatDate(best.date, "EEEE"),
      detail: `${best.done} ${best.done === 1 ? "session" : "sessions"} in one day.`,
    },
    {
      key: "streak",
      eyebrow: "Days in a row",
      title: `${stats.currentStreakDays} days`,
      detail: `Your longest run is ${stats.bestStreakDays} days.`,
    },
  ];
}

export function ShelvesGrowth() {
  const { state } = useStudy();
  const nav = useMobileNav();
  const week = weekProgress(state);
  const top = goalCountsSince(state, MONTH_START).slice(0, 5);
  const weeks = heatmapWeeks(state, 4);
  const calendar = Array.from({ length: 7 }, (_, weekday) => weeks.map((week) => week[weekday]));
  const [day, setDay] = useState<string | null>(null);
  const picked = day ? weeks.flat().find((item) => item.date === day) : null;

  return (
    <Screen title="Growth" large trailing={<ProfileButton />}>
      <button
        type="button"
        aria-label="Play your week"
        onClick={() => nav.present("story")}
        className="mx-press relative mx-4 flex h-[180px] w-[calc(100%-32px)] flex-col justify-end overflow-hidden rounded-[24px] bg-primary p-5 text-left text-primary-foreground"
      >
        <span className="text-[13px] font-medium opacity-80">Your week</span>
        <span className="type-heading text-[26px] leading-tight">
          {week.done} sessions and counting
        </span>
        <span className="absolute right-4 top-4 grid size-11 place-items-center rounded-full bg-primary-foreground text-primary">
          <Play className="size-5" aria-hidden />
        </span>
      </button>

      <Section title="Top goals this month">
        <ListGroup>
          {top.map((row, index) => (
            <ListRow
              key={row.goal.id}
              leading={
                <span className="flex items-center gap-3">
                  <span className="w-4 text-center text-[15px] tabular-nums text-muted-foreground">{index + 1}</span>
                  <GoalGlyph goal={row.goal} size={40} className="rounded-[8px]" />
                </span>
              }
              title={row.goal.title}
              subtitle={`${row.count} sessions`}
              onPress={() => nav.push("goal", { id: row.goal.id })}
            />
          ))}
        </ListGroup>
      </Section>

      <Section title={formatDate(STUDY_TODAY, "MMMM")}>
        <div className="mx-4 rounded-[24px] bg-card p-4">
          <div className="mb-3 min-h-[40px]" aria-live="polite">
            {picked ? (
              <>
                <div className="text-[13px] text-muted-foreground">{formatDate(picked.date, "EEEE, MMM d")}</div>
                <div className="type-stat text-[20px]">
                  {picked.count} {picked.count === 1 ? "session" : "sessions"}
                </div>
              </>
            ) : (
              <div className="text-[14px] text-muted-foreground">Tap a day to see what you did.</div>
            )}
          </div>
          <div className="mb-1.5 flex gap-[6px]" aria-hidden>
            {WEEKDAY_LETTER.map((letter, weekday) => (
              <span key={weekday} className="w-[38px] text-center text-[11px] text-muted-foreground">
                {letter}
              </span>
            ))}
          </div>
          <Heatmap weeks={calendar} cell={38} gap={6} selected={day} onSelect={setDay} label="Last four weeks" />
        </div>
      </Section>
    </Screen>
  );
}

/** Tap the right side to go on, the left to go back; the last card is the one to share. */
export function WeekStory() {
  const { state } = useStudy();
  const nav = useMobileNav();
  const slides = weekStory(state);
  const [index, setIndex] = useState(0);
  const sharing = index === slides.length;
  const slide = slides[Math.min(index, slides.length - 1)];
  const week = weekProgress(state);
  const stats = records(state);

  return (
    <div role="region" aria-label="Your week story" className="absolute inset-0 flex flex-col bg-primary text-primary-foreground">
      <div className="flex gap-1 px-3 pt-[calc(var(--mx-safe-top)+6px)]" aria-hidden>
        {[...slides, null].map((_, step) => (
          <span key={step} className="h-[3px] flex-1 overflow-hidden rounded-full bg-primary-foreground/30">
            <span className={cn("block h-full bg-primary-foreground", step <= index ? "w-full" : "w-0")} />
          </span>
        ))}
      </div>
      <div className="flex items-center justify-between px-4 pt-2">
        <span className="text-[14px] font-semibold">Your week</span>
        <IconButton label="Close" onClick={nav.dismiss} className="text-primary-foreground">
          <X className="size-5" />
        </IconButton>
      </div>

      {sharing ? (
        <div className="flex flex-1 flex-col justify-center px-8">
          <div className="rounded-[28px] bg-primary-foreground p-6 text-primary">
            <div className="text-[13px] font-medium opacity-70">Week of {formatDate(STUDY_WEEK_START, "MMM d")}</div>
            <div className="type-heading mt-1 text-[30px] leading-tight">{week.done} sessions</div>
            <div className="mt-1 text-[15px]">{stats.currentStreakDays}-day streak · {slides[1].title}</div>
          </div>
          <PrimaryButton
            className="mt-6 bg-primary-foreground text-primary"
            onClick={() => nav.toast("Share card ready")}
          >
            Share card
          </PrimaryButton>
          <button type="button" onClick={() => setIndex(index - 1)} className="mx-press mt-3 h-11 text-[15px] font-medium">
            Back
          </button>
        </div>
      ) : (
        <div className="relative flex-1">
          <div className="pointer-events-none flex h-full flex-col justify-center px-8" aria-live="polite">
            <div className="text-[15px] font-medium opacity-80">{slide.eyebrow}</div>
            <div className="type-heading mt-2 text-[44px] leading-[1.05]">{slide.title}</div>
            <div className="mt-3 text-[17px] opacity-90">{slide.detail}</div>
          </div>
          <button
            type="button"
            aria-label="Previous"
            disabled={index === 0}
            onClick={() => setIndex(index - 1)}
            className="absolute inset-y-0 left-0 w-1/3"
          />
          <button type="button" aria-label="Next" onClick={() => setIndex(index + 1)} className="absolute inset-y-0 right-0 w-2/3" />
        </div>
      )}
    </div>
  );
}
