"use client";

import { useState, type ReactNode } from "react";
import { X } from "lucide-react";
import { useReducedMotion } from "motion/react";
import { cn } from "@/lib/utils";
import { IconButton } from "@/features/ux-mobile/kit/primitives";
import { daysBetween, formatDate, WEEK_DATES } from "@/features/ux-mobile/format";
import { daySessions, goalCountsSince, records, weekProgress, type StudyState } from "@/features/ux-mobile/model";
import { STUDY_TODAY, STUDY_WEEK_START } from "@/features/ux-mobile/seed";

export interface StorySlide {
  key: string;
  eyebrow: string;
  title: string;
  detail: string;
  visual?: ReactNode;
}

const SLIDE_MS = 5000;

/** The findings a weekly story taps through. */
export function weekStory(state: StudyState): StorySlide[] {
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

/**
 * A full-screen story: tap the right side to go on and the left to go back,
 * with a progress row on top. With `autoAdvance` each slide moves on when its
 * segment fills; reduced motion leaves the pace to the reader.
 */
export function StoryViewer({
  label,
  title,
  slides,
  end,
  autoAdvance = false,
  onClose,
  onFinish = onClose,
  onRewind,
}: {
  label: string;
  title: string;
  slides: StorySlide[];
  /** A last step after the slides, such as a share card; it gets a way back. */
  end?: (back: () => void) => ReactNode;
  autoAdvance?: boolean;
  onClose: () => void;
  /** Next on the last step. */
  onFinish?: () => void;
  /** Previous on the first slide; without it, Previous is disabled there. */
  onRewind?: () => void;
}) {
  const reduced = Boolean(useReducedMotion());
  const [index, setIndex] = useState(0);
  const steps = slides.length + (end ? 1 : 0);
  const timed = autoAdvance && !reduced;
  const slide = slides[Math.min(index, slides.length - 1)];
  const next = () => (index + 1 < steps ? setIndex(index + 1) : onFinish());
  const previous = () => (index > 0 ? setIndex(index - 1) : onRewind?.());

  return (
    <div role="region" aria-label={label} className="absolute inset-0 flex flex-col bg-primary text-primary-foreground">
      <div className="flex gap-1 px-3 pt-[calc(var(--mx-safe-top)+6px)]" aria-hidden>
        {Array.from({ length: steps }, (_, step) => (
          <span key={step} className="h-[3px] flex-1 overflow-hidden rounded-full bg-primary-foreground/30">
            {step === index && timed ? (
              <span
                className="mx-story-fill block h-full bg-primary-foreground"
                style={{ animationDuration: `${SLIDE_MS}ms` }}
                onAnimationEnd={next}
              />
            ) : (
              <span className={cn("block h-full bg-primary-foreground", step <= index ? "w-full" : "w-0")} />
            )}
          </span>
        ))}
      </div>
      <div className="flex items-center justify-between px-4 pt-2">
        <span className="text-[14px] font-semibold">{title}</span>
        <IconButton label="Close" onClick={onClose} className="text-primary-foreground">
          <X className="size-5" />
        </IconButton>
      </div>

      {end && index === slides.length ? (
        end(previous)
      ) : (
        <div className="relative flex-1">
          <div className="pointer-events-none flex h-full flex-col justify-center px-8" aria-live="polite">
            <div className="text-[15px] font-medium opacity-80">{slide.eyebrow}</div>
            <div className="type-heading mt-2 text-[44px] leading-[1.05]">{slide.title}</div>
            <div className="mt-3 text-[17px] opacity-90">{slide.detail}</div>
            {slide.visual ? <div className="mt-8">{slide.visual}</div> : null}
          </div>
          <button
            type="button"
            aria-label="Previous"
            disabled={index === 0 && !onRewind}
            onClick={previous}
            className="absolute inset-y-0 left-0 w-1/3"
          />
          <button type="button" aria-label="Next" onClick={next} className="absolute inset-y-0 right-0 w-2/3" />
        </div>
      )}
    </div>
  );
}
