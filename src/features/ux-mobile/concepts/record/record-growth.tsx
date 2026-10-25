"use client";

import { useState } from "react";
import { MedalList, RecordGrid, StreakWeeks } from "@/features/ux-mobile/kit/achievements";
import { formatNumber, ProfileButton } from "@/features/ux-mobile/kit/blocks";
import { Bars } from "@/features/ux-mobile/kit/charts";
import { useMobileNav } from "@/features/ux-mobile/kit/nav-context";
import { Chip, ChipRow, GoalGlyph, HoldComplete, ListGroup, ListRow, PrimaryButton, Section } from "@/features/ux-mobile/kit/primitives";
import { Screen } from "@/features/ux-mobile/kit/screen";
import { formatDate, formatTime, shiftDate, weekOfLabel } from "@/features/ux-mobile/format";
import { daySessions, EFFORT_XP, progressOf, records, weeklyTotals, type SessionView } from "@/features/ux-mobile/model";
import { useStudy } from "@/features/ux-mobile/study-state";

const RANGES = [
  { key: "1m", label: "1M", weeks: 5 },
  { key: "3m", label: "3M", weeks: 13 },
  { key: "6m", label: "6M", weeks: 26 },
] as const;

type RangeKey = (typeof RANGES)[number]["key"];

export function RecordGrowth() {
  const { state } = useStudy();
  const nav = useMobileNav();
  const [range, setRange] = useState<RangeKey>("3m");
  const weeks = weeklyTotals(state, RANGES.find((item) => item.key === range)!.weeks);
  const total = weeks.reduce((sum, week) => sum + week.done, 0);
  const finished = weeks.slice(0, -1);
  const average = finished.reduce((sum, week) => sum + week.done, 0) / Math.max(1, finished.length);
  const stats = records(state);

  return (
    <Screen title="Growth" large trailing={<ProfileButton />}>
      <Section title="Progress" className="mt-2">
        <ChipRow>
          {RANGES.map((item) => (
            <Chip key={item.key} selected={item.key === range} onClick={() => setRange(item.key)}>
              {item.label}
            </Chip>
          ))}
        </ChipRow>
        <div className="mx-4 mt-3 rounded-[24px] bg-card p-4">
          <div className="type-figure text-[30px] leading-tight tabular-nums">{formatNumber(total)} sessions</div>
          <p className="text-[13px] text-muted-foreground">
            About {Math.round(average)} a week. Tap a week to see its sessions.
          </p>
          <Bars
            className="mt-4"
            height={120}
            onSelect={(weekStart) => nav.push("week", { start: weekStart })}
            data={weeks.map((week, index) => ({
              key: week.weekStart,
              label: index === weeks.length - 1 ? "Now" : "",
              value: week.done,
              ariaLabel: `${weekOfLabel(week.weekStart)}: ${week.done} sessions`,
            }))}
          />
        </div>
      </Section>

      <Section title="Weekly streak">
        <div className="mx-4 rounded-[24px] bg-card p-4">
          <div className="type-item text-[17px]">{stats.activeWeeks} weeks in a row</div>
          <StreakWeeks className="mt-3" />
        </div>
      </Section>

      <Section title="Trophy case">
        <MedalList />
      </Section>

      <Section title="Records">
        <RecordGrid />
      </Section>
    </Screen>
  );
}

export function RecordWeekScreen({ start }: { start: string }) {
  const { state } = useStudy();
  const nav = useMobileNav();
  const days = Array.from({ length: 7 }, (_, index) => {
    const date = shiftDate(start, index);
    return { date, sessions: daySessions(state, date).filter((session) => session.draft !== "let-go") };
  });
  const progress = progressOf(days.flatMap((day) => day.sessions));
  return (
    <Screen title={weekOfLabel(start)}>
      <p className="px-4 pt-1 text-[15px] text-muted-foreground">
        {progress.done} of {progress.planned} sessions
      </p>
      {days
        .filter((day) => day.sessions.length > 0)
        .map((day) => (
          <Section key={day.date} title={formatDate(day.date, "EEEE, MMM d")} className="mt-5">
            <ListGroup>
              {day.sessions.map((session) => (
                <ListRow
                  key={session.id}
                  leading={<GoalGlyph goal={session.goal} size={36} />}
                  title={session.goal.title}
                  subtitle={statusText(session)}
                  onPress={() => nav.push("session", { id: session.id, date: session.date })}
                />
              ))}
            </ListGroup>
          </Section>
        ))}
    </Screen>
  );
}

function statusText(session: SessionView) {
  if (session.done) return `Done · ${formatTime(session.time)}`;
  if (session.status === "missed") return "Missed";
  return formatTime(session.time);
}

export function RecordSessionScreen({ id, date }: { id: string; date: string }) {
  const { state } = useStudy();
  const nav = useMobileNav();
  const session = daySessions(state, date).find((item) => item.id === id);
  if (!session) return <Screen title="Session">{null}</Screen>;
  const canComplete = session.live && session.status !== "missed";
  return (
    <Screen title={session.goal.title}>
      <div className="flex flex-col items-center px-6 pt-4 text-center">
        <GoalGlyph goal={session.goal} size={72} />
        <div className="mt-3 text-[15px] text-muted-foreground">
          {formatDate(session.date, "EEEE, MMM d")} · {formatTime(session.time)}
        </div>
        <div className="type-heading mt-1 text-[22px]">{statusText(session)}</div>
        {session.done ? (
          <div className="mt-1 text-[14px] text-muted-foreground">+{EFFORT_XP[session.goal.effort]} XP</div>
        ) : null}
        {canComplete ? <HoldComplete session={session} size="lg" className="mt-5" /> : null}
      </div>
      {session.goal.note ? (
        <Section title="Note">
          <p className="px-4 text-[15px] leading-relaxed">{session.goal.note}</p>
        </Section>
      ) : null}
      <div className="px-4 pt-8">
        <PrimaryButton onClick={() => nav.push("goal", { id: session.goal.id })}>Open {session.goal.title}</PrimaryButton>
      </div>
    </Screen>
  );
}
