"use client";

import { useState } from "react";
import { Play } from "lucide-react";
import { ProfileButton } from "@/features/ux-mobile/kit/blocks";
import { Heatmap } from "@/features/ux-mobile/kit/charts";
import { useMobileNav } from "@/features/ux-mobile/kit/nav-context";
import { GoalGlyph, ListGroup, ListRow, PrimaryButton, Section } from "@/features/ux-mobile/kit/primitives";
import { Screen } from "@/features/ux-mobile/kit/screen";
import { StoryViewer, weekStory } from "@/features/ux-mobile/kit/story";
import { formatDate } from "@/features/ux-mobile/format";
import { goalCountsSince, heatmapWeeks, records, WEEKDAY_LETTER, weekProgress } from "@/features/ux-mobile/model";
import { STUDY_TODAY, STUDY_WEEK_START } from "@/features/ux-mobile/seed";
import { useStudy } from "@/features/ux-mobile/study-state";

const MONTH_START = "2026-10-01";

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

/** The weekly story; its last card is the one to share. */
export function WeekStory() {
  const { state } = useStudy();
  const nav = useMobileNav();
  const slides = weekStory(state);
  const week = weekProgress(state);
  const stats = records(state);

  return (
    <StoryViewer
      label="Your week story"
      title="Your week"
      slides={slides}
      onClose={nav.dismiss}
      end={(back) => (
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
          <button type="button" onClick={back} className="mx-press mt-3 h-11 text-[15px] font-medium">
            Back
          </button>
        </div>
      )}
    />
  );
}
