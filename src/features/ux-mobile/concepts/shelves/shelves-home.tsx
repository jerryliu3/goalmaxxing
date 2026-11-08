"use client";

import { useState, type ReactNode } from "react";
import { Sparkles } from "lucide-react";
import type { GoalCategoryKey } from "@cadence/shared/brand";
import { getGoalCategoryLabel } from "@/lib/goals/category";
import { ProfileButton, sessionTiming } from "@/features/ux-mobile/kit/blocks";
import { useMobileNav } from "@/features/ux-mobile/kit/nav-context";
import { Avatar, Chip, ChipRow, GoalGlyph, HoldComplete, Section, SnapRow } from "@/features/ux-mobile/kit/primitives";
import { Screen } from "@/features/ux-mobile/kit/screen";
import { dayLabel, formatTime, WEEK_DATES } from "@/features/ux-mobile/format";
import { daySessions, isPinned, STUDY_PARTNER, todaySessions, type SessionView } from "@/features/ux-mobile/model";
import { STUDY_GOALS, STUDY_TODAY, type StudyGoal } from "@/features/ux-mobile/seed";
import { useStudy } from "@/features/ux-mobile/study-state";

const CATEGORIES = [...new Set(STUDY_GOALS.map((goal) => goal.category))];

const COACH_QUESTIONS = [
  "Where should Strength go this week?",
  "How do I keep Thursday light?",
  "Am I on pace for 20 books?",
];

export function ShelvesHome() {
  const { state } = useStudy();
  const nav = useMobileNav();
  const [category, setCategory] = useState<GoalCategoryKey | "all">("all");
  const matches = (goal: StudyGoal) => category === "all" || goal.category === category;
  const jumpBack = STUDY_GOALS.filter(matches)
    .sort((left, right) => Number(isPinned(state, right)) - Number(isPinned(state, left)))
    .slice(0, 6);
  const today = todaySessions(state).filter((session) => matches(session.goal));
  const days = WEEK_DATES.filter((date) => date > STUDY_TODAY)
    .map((date) => ({
      date,
      sessions: daySessions(state, date).filter((session) => session.draft !== "let-go" && matches(session.goal)),
    }))
    .filter((day) => day.sessions.length > 0);

  return (
    <Screen title="Good morning" large trailing={<ProfileButton />}>
      <ChipRow>
        <Chip selected={category === "all"} onClick={() => setCategory("all")}>
          All
        </Chip>
        {CATEGORIES.map((key) => (
          <Chip key={key} selected={category === key} onClick={() => setCategory(key)}>
            {getGoalCategoryLabel(key, key)}
          </Chip>
        ))}
      </ChipRow>

      <div className="mx-4 mt-3 grid grid-cols-2 gap-2" role="group" aria-label="Jump back in">
        {jumpBack.map((goal) => (
          <button
            key={goal.id}
            type="button"
            onClick={() => nav.push("goal", { id: goal.id })}
            className="mx-press flex h-14 items-center gap-2.5 overflow-hidden rounded-[10px] bg-card pr-2 text-left"
          >
            <GoalGlyph goal={goal} size={56} className="rounded-none" />
            <span className="line-clamp-2 text-[14px] font-semibold leading-tight">{goal.title}</span>
          </button>
        ))}
      </div>

      {today.length > 0 ? (
        <Shelf title="Today">
          {today.map((session) => (
            <SessionCard key={session.id} session={session} />
          ))}
        </Shelf>
      ) : null}

      {days.length > 0 ? (
        <Shelf title="This week">
          {days.map((day) => (
            <button
              key={day.date}
              type="button"
              onClick={() => nav.push("day", { date: day.date })}
              className="mx-press w-[148px] rounded-[16px] bg-card p-3 text-left"
            >
              <span className="flex -space-x-2">
                {day.sessions.slice(0, 3).map((session) => (
                  <GoalGlyph key={session.id} goal={session.goal} size={32} className="ring-2 ring-card" />
                ))}
              </span>
              <span className="type-item mt-3 block text-[16px]">{dayLabel(day.date)}</span>
              <span className="block text-[13px] text-muted-foreground">
                {day.sessions.length} {day.sessions.length === 1 ? "session" : "sessions"}
              </span>
            </button>
          ))}
        </Shelf>
      ) : null}

      {category === "all" ? (
        <>
          <Shelf title="Coach suggestions">
            {COACH_QUESTIONS.map((question) => (
              <button
                key={question}
                type="button"
                onClick={() => nav.openSheet("coach", { q: question })}
                className="mx-press flex h-[132px] w-[200px] flex-col justify-between rounded-[16px] bg-selection p-3.5 text-left text-selection-foreground"
              >
                <Sparkles className="size-5" aria-hidden />
                <span className="text-[16px] font-semibold leading-snug">{question}</span>
              </button>
            ))}
          </Shelf>

          <Shelf title="Maya's week">
            {STUDY_PARTNER.today.map((item) => (
              <button
                key={item.title}
                type="button"
                onClick={() => nav.push("person", { id: STUDY_PARTNER.id })}
                className="mx-press w-[148px] rounded-[16px] bg-card p-3 text-left"
              >
                <Avatar initials={STUDY_PARTNER.initials} category={STUDY_PARTNER.category} size={32} />
                <span className="type-item mt-3 block truncate text-[16px]">{item.title}</span>
                <span className="block text-[13px] text-muted-foreground">{item.done ? "Done" : formatTime(item.time)}</span>
              </button>
            ))}
          </Shelf>
        </>
      ) : null}
    </Screen>
  );
}

function Shelf({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Section title={title}>
      <SnapRow label={title}>{children}</SnapRow>
    </Section>
  );
}

function SessionCard({ session }: { session: SessionView }) {
  const nav = useMobileNav();
  return (
    <div className="relative w-[148px]">
      <button
        type="button"
        aria-label={`${session.goal.title}, ${sessionTiming(session)}`}
        onClick={() => nav.openSheet("session", { id: session.id })}
        className="mx-press block w-full text-left"
      >
        <GoalGlyph goal={session.goal} size={148} className="rounded-[16px]" />
        <span className="mt-2 block truncate text-[15px] font-semibold">{session.goal.title}</span>
        <span className="block truncate text-[13px] text-muted-foreground">{sessionTiming(session)}</span>
      </button>
      {session.status === "missed" ? null : (
        <HoldComplete session={session} size="sm" className="absolute right-2 top-[108px]" />
      )}
    </div>
  );
}

export function ShelvesDayScreen({ date }: { date: string }) {
  const { state } = useStudy();
  const sessions = daySessions(state, date).filter((session) => session.draft !== "let-go");
  return (
    <Screen title={dayLabel(date)}>
      <div className="mt-1 space-y-2 px-4">
        {sessions.map((session) => (
          <div key={session.id} className="relative flex items-center gap-3 rounded-[18px] bg-card p-3">
            <GoalGlyph goal={session.goal} size={48} />
            <div className="min-w-0 flex-1">
              <div className="type-item truncate text-[16px]">{session.goal.title}</div>
              <div className="text-[13px] text-muted-foreground">{sessionTiming(session)}</div>
            </div>
            <HoldComplete session={session} />
          </div>
        ))}
      </div>
    </Screen>
  );
}
