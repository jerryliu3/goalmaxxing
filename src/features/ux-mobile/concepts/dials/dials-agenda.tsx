"use client";

import type { ReactNode } from "react";
import { DashboardGrid } from "@/features/ux-mobile/concepts/dials/dials-dashboard";
import { ProfileButton, ReviewRow, SessionRow, sessionTiming } from "@/features/ux-mobile/kit/blocks";
import { Pips, Ring } from "@/features/ux-mobile/kit/charts";
import { categoryInk } from "@/features/ux-mobile/kit/color";
import { useMobileNav } from "@/features/ux-mobile/kit/nav-context";
import { GoalGlyph, HoldComplete, ListGroup, ListRow, Section } from "@/features/ux-mobile/kit/primitives";
import { Screen } from "@/features/ux-mobile/kit/screen";
import { TrendPanel } from "@/features/ux-mobile/kit/trend";
import { daysBetween, formatDate, recentWeeks, WEEK_DATES, weekOfLabel } from "@/features/ux-mobile/format";
import {
  dailySeries,
  goalWeek,
  nextSession,
  percentOf,
  records,
  scoreByDay,
  scoreSeries,
  slippedSessions,
  todayProgress,
  todaySessions,
  weekByDay,
  weeklyTotals,
  weekProgress,
  type SessionView,
  type StudyState,
} from "@/features/ux-mobile/model";
import { STUDY_GOALS, STUDY_TODAY } from "@/features/ux-mobile/seed";
import { useStudy } from "@/features/ux-mobile/study-state";

export type DialKind = "today" | "week" | "score";

const DIAL_COLOR: Record<DialKind, string> = {
  today: "var(--gm-today)",
  week: "var(--primary)",
  score: "var(--foreground)",
};

function signed(value: number) {
  return `${value >= 0 ? "+" : "−"}${Math.abs(value)}`;
}

function dialValues(state: StudyState) {
  const scores = scoreSeries(state);
  const score = scores[scores.length - 1];
  return {
    today: todayProgress(state),
    week: weekProgress(state),
    scores,
    score,
    delta: score - scores[scores.length - 2],
    low: Math.min(...scores),
    high: Math.max(...scores),
  };
}

export function DialsAgenda() {
  const { state } = useStudy();
  const nav = useMobileNav();
  const dials = dialValues(state);
  const next = nextSession(state);
  const rest = todaySessions(state).filter((session) => session.id !== next?.id);
  return (
    <Screen title="Agenda" large trailing={<ProfileButton />}>
      <div className="mx-4 mt-1 grid grid-cols-3 gap-2">
        <DialButton
          kind="today"
          name="Today"
          label={`Today, ${dials.today.done} of ${dials.today.planned}`}
          value={dials.today.done}
          target={dials.today.planned}
          figure={`${dials.today.done}/${dials.today.planned}`}
        />
        <DialButton
          kind="week"
          name="Week"
          label={`Week, ${dials.week.done} of ${dials.week.planned}`}
          value={dials.week.done}
          target={dials.week.planned}
          figure={`${percentOf(dials.week.done, dials.week.planned)}%`}
        />
        <DialButton
          kind="score"
          name="Goal score"
          label={`Goal score, ${dials.score}, ${signed(dials.delta)} on last week`}
          value={dials.score - dials.low}
          target={dials.high - dials.low}
          figure={String(dials.score)}
          detail={signed(dials.delta)}
        />
      </div>

      {next ? (
        <Section title="Next up">
          <NextUp session={next} />
        </Section>
      ) : null}

      {rest.length > 0 ? (
        <Section title={next?.date === STUDY_TODAY ? "Rest of today" : "Today"}>
          <ListGroup>
            {rest.map((session) => (
              <SessionRow key={session.id} session={session} />
            ))}
          </ListGroup>
        </Section>
      ) : null}

      {slippedSessions(state).length > 0 ? (
        <ListGroup className="mt-4">
          <ReviewRow />
        </ListGroup>
      ) : null}

      <Section title="Dashboard" action={{ label: "Edit", onPress: () => nav.openSheet("dashboard") }}>
        <DashboardGrid />
      </Section>
    </Screen>
  );
}

function DialButton({
  kind,
  name,
  label,
  value,
  target,
  figure,
  detail,
}: {
  kind: DialKind;
  name: string;
  label: string;
  value: number;
  target: number;
  figure: string;
  detail?: string;
}) {
  const nav = useMobileNav();
  return (
    <button
      type="button"
      aria-label={label}
      onClick={() => nav.push("dial", { kind })}
      className="mx-press flex flex-col items-center gap-2 rounded-[24px] bg-card px-1 pb-3 pt-4"
    >
      <Ring value={value} target={target} size={88} stroke={9} color={DIAL_COLOR[kind]} label={label}>
        <span className="type-stat text-[19px] leading-none tabular-nums">{figure}</span>
        {detail ? <span className="mt-1 text-[11px] text-muted-foreground">{detail}</span> : null}
      </Ring>
      <span className="text-[13px] font-medium">{name}</span>
    </button>
  );
}

function NextUp({ session }: { session: SessionView }) {
  const nav = useMobileNav();
  return (
    <div className="relative mx-4 flex items-center gap-3 rounded-[24px] bg-card p-4">
      <GoalGlyph goal={session.goal} size={48} />
      <button
        type="button"
        onClick={() => nav.openSheet("session", { id: session.id })}
        className="min-w-0 flex-1 text-left after:absolute after:inset-0 after:rounded-[24px] after:content-['']"
      >
        <span className="type-item block truncate text-[17px]">{session.goal.title}</span>
        <span className="block text-[13px] text-muted-foreground">{sessionTiming(session)}</span>
      </button>
      <HoldComplete session={session} size="lg" className="relative z-10" />
    </div>
  );
}

/* Deep dives -------------------------------------------------------------- */

export function DialScreen({ kind }: { kind: DialKind }) {
  switch (kind) {
    case "today":
      return <TodayDial />;
    case "week":
      return <WeekDial />;
    case "score":
      return <ScoreDial />;
  }
}

function DialLayout({
  title,
  figure,
  sentence,
  about,
  trend,
  children,
}: {
  title: string;
  figure: ReactNode;
  sentence: string;
  about: string;
  trend: ReactNode;
  children: ReactNode;
}) {
  return (
    <Screen title={title}>
      <div className="px-4 pt-1">
        <div className="type-figure text-[52px] leading-none tabular-nums">{figure}</div>
        <p className="mt-2 text-[16px] leading-snug">{sentence}</p>
      </div>
      <Section title="Trend">{trend}</Section>
      <Section title="What moved it">{children}</Section>
      <Section title="How it works">
        <p className="px-4 text-[15px] leading-relaxed text-muted-foreground">{about}</p>
      </Section>
    </Screen>
  );
}

function TodayDial() {
  const { state } = useStudy();
  const progress = todayProgress(state);
  const sessions = todaySessions(state);
  const open = sessions.filter((session) => !session.done && session.draft !== "let-go");
  const daily = (key: string, label: string, days: number) => {
    const series = dailySeries(state, days);
    return { key, label, values: series.map((day) => day.count), labels: series.map((day) => formatDate(day.date)) };
  };
  const weekly = weeklyTotals(state, 26);
  const ranges = [
    daily("w", "W", 7),
    daily("m", "M", 30),
    {
      key: "6m",
      label: "6M",
      values: weekly.map((week) => week.done),
      labels: weekly.map((week) => weekOfLabel(week.weekStart)),
    },
  ];
  return (
    <DialLayout
      title="Today"
      figure={`${progress.done} of ${progress.planned}`}
      sentence={
        open.length === 0
          ? "Everything planned today is done."
          : `${open.length} left: ${open.map((session) => session.goal.title).join(", ")}.`
      }
      about="Today counts the sessions planned for today. Finished sessions stay on the list with their check."
      trend={
        <TrendPanel
          ranges={ranges}
          format={(value) => `${value} ${value === 1 ? "session" : "sessions"}`}
          label="Sessions per day"
          color={DIAL_COLOR.today}
          floor={0}
        />
      }
    >
      <ListGroup>
        {sessions.map((session) => (
          <SessionRow key={session.id} session={session} />
        ))}
      </ListGroup>
    </DialLayout>
  );
}

function WeekDial() {
  const { state } = useStudy();
  const nav = useMobileNav();
  const progress = weekProgress(state);
  const daysLeft = daysBetween(STUDY_TODAY, WEEK_DATES[6]);
  const byDay = weekByDay(state);
  const weeks = (key: string, label: string, count: number) => {
    const totals = weeklyTotals(state, count);
    return {
      key,
      label,
      values: totals.map((week) => percentOf(week.done, week.planned)),
      labels: totals.map((week) => weekOfLabel(week.weekStart)),
    };
  };
  const ranges = [
    {
      key: "w",
      label: "W",
      values: byDay.map((day) => percentOf(day.done, day.planned)),
      labels: byDay.map((day) => formatDate(day.date)),
    },
    weeks("m", "M", 5),
    weeks("6m", "6M", 26),
  ];
  return (
    <DialLayout
      title="This week"
      figure={`${percentOf(progress.done, progress.planned)}%`}
      sentence={`${progress.done} of ${progress.planned} sessions, with ${daysLeft} ${daysLeft === 1 ? "day" : "days"} to go.`}
      about="Week counts the sessions your plan places from Monday to Sunday. Moves and let-gos count once you save them."
      trend={
        <TrendPanel ranges={ranges} format={(value) => `${value}%`} label="Weekly completion" color={DIAL_COLOR.week} floor={0} />
      }
    >
      <ListGroup>
        {STUDY_GOALS.map((goal) => {
          const week = goalWeek(state, goal.id);
          if (week.planned === 0) return null;
          return (
            <ListRow
              key={goal.id}
              leading={<GoalGlyph goal={goal} size={36} />}
              title={goal.title}
              subtitle={`${week.done} of ${week.planned} this week`}
              trailing={<Pips done={week.done} total={week.planned} color={categoryInk(goal.category)} />}
              onPress={() => nav.push("goal", { id: goal.id })}
            />
          );
        })}
      </ListGroup>
    </DialLayout>
  );
}

function ScoreDial() {
  const { state } = useStudy();
  const nav = useMobileNav();
  const dials = dialValues(state);
  const week = weekProgress(state);
  const slipped = slippedSessions(state).length;
  const byDay = scoreByDay(state);
  const weeks = (key: string, label: string, count: number) => ({
    key,
    label,
    values: scoreSeries(state, count),
    labels: recentWeeks(count).map(weekOfLabel),
  });
  const ranges = [
    { key: "w", label: "W", values: byDay.map((day) => day.score), labels: byDay.map((day) => formatDate(day.date)) },
    weeks("m", "M", 5),
    weeks("6m", "6M", 26),
  ];
  return (
    <DialLayout
      title="Goal score"
      figure={dials.score}
      sentence={`${signed(dials.delta)} on last week${dials.score >= dials.high ? ", your best in 12 weeks" : ""}.`}
      about="Goal score rises with each session you finish and slips when sessions go missed. This week's number is provisional until Sunday."
      trend={
        <TrendPanel ranges={ranges} format={String} label="Goal score" color={DIAL_COLOR.score} />
      }
    >
      <ListGroup>
        <ListRow
          title="Sessions finished"
          subtitle="This week"
          chevron={false}
          trailing={<span className="type-stat text-[17px] tabular-nums">{week.done}</span>}
        />
        <ListRow
          title="Sessions missed"
          subtitle={slipped > 0 ? "Review to move them or let them go" : "Nothing to review"}
          onPress={slipped > 0 ? () => nav.openSheet("recovery") : undefined}
          trailing={<span className="type-stat text-[17px] tabular-nums">{slipped}</span>}
        />
        <ListRow
          title="Active weeks in a row"
          chevron={false}
          trailing={<span className="type-stat text-[17px] tabular-nums">{records(state).activeWeeks}</span>}
        />
      </ListGroup>
    </DialLayout>
  );
}
