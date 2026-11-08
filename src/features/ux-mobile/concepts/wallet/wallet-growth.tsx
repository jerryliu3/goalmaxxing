"use client";

import { useState } from "react";
import { Check, Flag, Trophy } from "lucide-react";
import { getGoalCategoryLabel } from "@/lib/goals/category";
import { formatNumber, ProfileButton } from "@/features/ux-mobile/kit/blocks";
import { Bars, SegmentBar } from "@/features/ux-mobile/kit/charts";
import { categoryInk, categorySegments } from "@/features/ux-mobile/kit/color";
import { useMobileNav } from "@/features/ux-mobile/kit/nav-context";
import { CategoryDot, GoalGlyph, ListGroup, ListRow, ProgressBar, Section, Stat } from "@/features/ux-mobile/kit/primitives";
import { Screen } from "@/features/ux-mobile/kit/screen";
import { formatDate, weekOfLabel } from "@/features/ux-mobile/format";
import {
  activeMonths,
  dayTotals,
  levelProgress,
  monthSummary,
  percentOf,
  progressOf,
  WEEKDAY_LETTER,
  weeklyXp,
  weekProgress,
} from "@/features/ux-mobile/model";
import { STUDY_TODAY } from "@/features/ux-mobile/seed";
import { useStudy } from "@/features/ux-mobile/study-state";

type DayTotal = ReturnType<typeof dayTotals>[number];

const THIS_MONTH = `${STUDY_TODAY.slice(0, 7)}-01`;

function DayBreakdown({ day }: { day: DayTotal }) {
  const categories = [...new Set(day.sessions.map((session) => session.goal.category))];
  if (categories.length === 0) {
    return <p className="mt-4 text-[14px] text-muted-foreground">Nothing planned.</p>;
  }
  return (
    <ul aria-label={`${formatDate(day.date, "EEEE")} by category`} className="mt-4 space-y-2.5">
      {categories.map((category) => {
        const sessions = day.sessions.filter((session) => session.goal.category === category);
        const { done, planned } = progressOf(sessions);
        return (
          <li key={category} className="flex items-center gap-2.5 text-[14px]">
            <CategoryDot category={category} />
            <span className="font-medium">{getGoalCategoryLabel(category, category)}</span>
            <span className="min-w-0 flex-1 truncate text-muted-foreground">
              {sessions.map((session) => session.goal.title).join(", ")}
            </span>
            <span className="tabular-nums">
              {done} of {planned}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/** Apple Card's activity for goals: category-stacked days, XP as rewards, and monthly statements. */
export function WalletGrowth() {
  const { state } = useStudy();
  const nav = useMobileNav();
  const days = dayTotals(state);
  const [selected, setSelected] = useState(STUDY_TODAY);
  const day = days.find((item) => item.date === selected) ?? days[0];
  const week = weekProgress(state);
  const level = levelProgress(state);
  const xp = weeklyXp(state, 8);
  const thisWeekXp = xp[xp.length - 1].xp;

  return (
    <Screen title="Growth" large trailing={<ProfileButton />}>
      <section aria-label="Weekly activity" className="mx-4 mt-2 rounded-[22px] bg-card p-4">
        <div className="flex items-baseline justify-between gap-3">
          <h3 className="type-heading text-[20px] leading-tight">Weekly activity</h3>
          <span className="text-[13px] text-muted-foreground">
            {week.done} of {week.planned} this week
          </span>
        </div>
        <p className="mt-1 text-[15px]" aria-live="polite">
          <span className="font-semibold">{formatDate(day.date, "EEEE")}</span>{" "}
          <span className="text-muted-foreground">
            {day.done} of {day.planned} done
          </span>
        </p>
        <Bars
          data={days.map((item, index) => ({
            key: item.date,
            label: WEEKDAY_LETTER[index],
            value: item.done,
            target: item.planned,
            segments: categorySegments(item.byCategory),
            ariaLabel: `${formatDate(item.date, "EEEE")}: ${item.done} of ${item.planned}`,
          }))}
          selected={selected}
          onSelect={setSelected}
          height={140}
          className="mt-4"
        />
        <DayBreakdown day={day} />
      </section>

      <Section title="Rewards">
        <div className="mx-4 rounded-[22px] bg-card p-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-[13px] text-muted-foreground">Level {level.level}</div>
              <div className="type-stat text-[28px] leading-tight tabular-nums">
                {formatNumber(level.value)}
                <span className="text-[15px] text-muted-foreground"> of {formatNumber(level.target)} XP</span>
              </div>
            </div>
            <Trophy className="size-6 text-muted-foreground" aria-hidden />
          </div>
          <ProgressBar value={level.value} target={level.target} label={`Level ${level.level} progress`} className="mt-3" />
          <p className="mt-3 text-[14px] text-muted-foreground">
            {formatNumber(thisWeekXp)} XP this week · {formatNumber(level.total)} all time
          </p>
          <Bars
            data={xp.map((item) => ({
              key: item.weekStart,
              label: formatDate(item.weekStart, "d"),
              value: item.xp,
              ariaLabel: `${weekOfLabel(item.weekStart)}: ${formatNumber(item.xp)} XP`,
            }))}
            height={64}
            className="mt-3"
          />
        </div>
      </Section>

      <Section title="Statements">
        <ListGroup>
          {activeMonths().map((month) => {
            const summary = monthSummary(state, month);
            return (
              <ListRow
                key={month}
                title={formatDate(month, "MMMM yyyy")}
                subtitle={`${summary.done} sessions · ${summary.activeDays} active days`}
                trailing={month === THIS_MONTH ? <span className="text-[13px] text-muted-foreground">So far</span> : null}
                onPress={() => nav.push("statement", { month })}
              />
            );
          })}
        </ListGroup>
      </Section>
    </Screen>
  );
}

/** One month, read like a statement: the total, where it went, and what stood out. */
export function WalletStatementScreen({ month }: { month: string }) {
  const { state } = useStudy();
  const nav = useMobileNav();
  const summary = monthSummary(state, month);
  const segments = categorySegments(summary.byCategory);
  const highlights = [
    ...summary.finished.map((goal) => ({
      id: goal.id,
      title: `Finished ${goal.title}`,
      date: goal.finishedOn,
      category: goal.category,
      finished: true,
    })),
    ...summary.milestones.map(({ goal, milestone }) => ({
      id: milestone.id,
      title: `${goal.title}: ${milestone.label}`,
      date: milestone.date,
      category: goal.category,
      finished: false,
    })),
  ].sort((left, right) => left.date.localeCompare(right.date));

  return (
    <Screen title={`${formatDate(month, "MMMM")} statement`}>
      <div className="px-4 pt-1">
        <div className="text-[13px] text-muted-foreground">
          {month === THIS_MONTH ? `Through ${formatDate(STUDY_TODAY, "MMMM d")}` : formatDate(month, "MMMM yyyy")}
        </div>
        <div className="type-stat mt-1 text-[44px] leading-none tabular-nums">
          {summary.done}
          <span className="text-[17px] text-muted-foreground"> sessions</span>
        </div>
        <div className="mt-4 flex gap-8">
          <Stat label="Active days" value={summary.activeDays} />
          <Stat label="Goals" value={summary.goals.length} />
        </div>
        {segments.length > 0 ? (
          <SegmentBar segments={segments} height={12} label={`${formatDate(month, "MMMM")} by category`} className="mt-5" />
        ) : null}
      </div>

      {segments.length > 0 ? (
        <Section title="By category">
          <ListGroup>
            {segments.map((segment) => (
              <ListRow
                key={segment.key}
                leading={<CategoryDot category={segment.key} className="mx-1.5" />}
                title={getGoalCategoryLabel(segment.key, segment.key)}
                chevron={false}
                trailing={
                  <span className="text-[15px] tabular-nums text-muted-foreground">
                    {segment.value} · {percentOf(segment.value, summary.done)}%
                  </span>
                }
              />
            ))}
          </ListGroup>
        </Section>
      ) : null}

      {summary.goals.length > 0 ? (
        <Section title="By goal">
          <ListGroup>
            {summary.goals.map(({ goal, count }) => (
              <ListRow
                key={goal.id}
                leading={<GoalGlyph goal={goal} size={36} />}
                title={goal.title}
                trailing={<span className="text-[15px] tabular-nums text-muted-foreground">{count}</span>}
                onPress={() => nav.push("goal", { id: goal.id })}
              />
            ))}
          </ListGroup>
        </Section>
      ) : null}

      {highlights.length > 0 ? (
        <Section title="Highlights">
          <ListGroup>
            {highlights.map((item) => (
              <ListRow
                key={item.id}
                leading={
                  item.finished ? (
                    <Check className="size-5" style={{ color: categoryInk(item.category) }} aria-hidden />
                  ) : (
                    <Flag className="size-5" style={{ color: categoryInk(item.category) }} aria-hidden />
                  )
                }
                title={item.title}
                subtitle={formatDate(item.date, "MMM d")}
                chevron={false}
              />
            ))}
          </ListGroup>
        </Section>
      ) : null}
    </Screen>
  );
}
