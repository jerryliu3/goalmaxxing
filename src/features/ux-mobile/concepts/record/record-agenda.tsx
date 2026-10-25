"use client";

import { ChevronRight } from "lucide-react";
import { formatNumber, ProfileButton, ReviewRow, SessionRow } from "@/features/ux-mobile/kit/blocks";
import { useMobileNav } from "@/features/ux-mobile/kit/nav-context";
import { ListGroup, Section } from "@/features/ux-mobile/kit/primitives";
import { Screen } from "@/features/ux-mobile/kit/screen";
import { dayLabel, WEEK_DATES } from "@/features/ux-mobile/format";
import {
  daySessions,
  records,
  slippedSessions,
  todaySessions,
  weeklyXp,
  weekProgress,
} from "@/features/ux-mobile/model";
import { STUDY_TODAY, STUDY_WEEK_START } from "@/features/ux-mobile/seed";
import { useStudy } from "@/features/ux-mobile/study-state";

export function RecordAgenda() {
  const { state } = useStudy();
  const nav = useMobileNav();
  const week = weekProgress(state);
  const streak = records(state).currentStreakDays;
  const xp = weeklyXp(state, 1)[0].xp;
  const upcoming = WEEK_DATES.filter((date) => date > STUDY_TODAY)
    .map((date) => ({ date, sessions: daySessions(state, date).filter((session) => session.draft !== "let-go") }))
    .filter((day) => day.sessions.length > 0);
  const summary = [
    { label: "This week", value: `${week.done}/${week.planned}` },
    { label: "Streak", value: `${streak} days` },
    { label: "XP", value: formatNumber(xp) },
  ];

  return (
    <Screen title="Agenda" large trailing={<ProfileButton />}>
      <button
        type="button"
        aria-label={`This week: ${week.done} of ${week.planned} sessions, ${streak}-day streak, ${xp} XP`}
        onClick={() => nav.push("week", { start: STUDY_WEEK_START })}
        className="mx-press mx-4 flex w-[calc(100%-32px)] items-center gap-2 rounded-[22px] bg-card px-4 py-3 text-left"
      >
        {summary.map((item) => (
          <span key={item.label} className="flex-1">
            <span className="block text-[12px] text-muted-foreground">{item.label}</span>
            <span className="type-stat block text-[19px] tabular-nums">{item.value}</span>
          </span>
        ))}
        <ChevronRight className="size-4 text-muted-foreground" aria-hidden />
      </button>

      <Section title="Today">
        <ListGroup>
          {todaySessions(state).map((session) => (
            <SessionRow key={session.id} session={session} />
          ))}
        </ListGroup>
      </Section>

      {slippedSessions(state).length > 0 ? (
        <ListGroup className="mt-4">
          <ReviewRow />
        </ListGroup>
      ) : null}

      <Section title="Coming up">
        {upcoming.map((day) => (
          <div key={day.date} className="mt-3 first:mt-0">
            <div className="px-4 pb-1.5 text-[13px] font-medium text-muted-foreground">{dayLabel(day.date)}</div>
            <ListGroup>
              {day.sessions.map((session) => (
                <SessionRow key={session.id} session={session} />
              ))}
            </ListGroup>
          </div>
        ))}
      </Section>
    </Screen>
  );
}
