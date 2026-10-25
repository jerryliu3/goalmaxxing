"use client";

import { formatNumber, ProfileButton } from "@/features/ux-mobile/kit/blocks";
import { Ring, Sparkline } from "@/features/ux-mobile/kit/charts";
import { useMobileNav } from "@/features/ux-mobile/kit/nav-context";
import { Section, Stat, Tile } from "@/features/ux-mobile/kit/primitives";
import { Screen } from "@/features/ux-mobile/kit/screen";
import { TrendPanel } from "@/features/ux-mobile/kit/trend";
import { recentWeeks, weekOfLabel } from "@/features/ux-mobile/format";
import {
  levelProgress,
  percentOf,
  records,
  weeklyActiveDays,
  weeklyTotals,
  weeklyXp,
  type StudyState,
} from "@/features/ux-mobile/model";
import { useStudy } from "@/features/ux-mobile/study-state";

export type TrendKey = "consistency" | "volume" | "xp" | "active";

interface Trend {
  key: TrendKey;
  title: string;
  format: (value: number) => string;
  /** How a change between months reads: "6 points", "2 sessions". */
  change: (value: number) => string;
  about: string;
}

const plural = (value: number, unit: string) => `${value} ${unit}${value === 1 ? "" : "s"}`;

const TRENDS: Trend[] = [
  {
    key: "consistency",
    title: "Consistency",
    format: (value) => `${value}%`,
    change: (value) => plural(value, "point"),
    about: "The share of planned sessions you finished each week.",
  },
  {
    key: "volume",
    title: "Sessions",
    format: (value) => plural(value, "session"),
    change: (value) => plural(value, "session"),
    about: "Finished sessions per week, across every goal.",
  },
  {
    key: "xp",
    title: "XP",
    format: (value) => `${formatNumber(value)} XP`,
    change: (value) => `${formatNumber(value)} XP`,
    about: "XP earned per week. Hard sessions earn more than easy ones.",
  },
  {
    key: "active",
    title: "Active days",
    format: (value) => `${value} of 7 days`,
    change: (value) => plural(value, "day"),
    about: "Days each week with at least one finished session.",
  },
];

function trendValues(state: StudyState, key: TrendKey, weeks: number) {
  switch (key) {
    case "consistency":
      return weeklyTotals(state, weeks).map((week) => percentOf(week.done, week.planned));
    case "volume":
      return weeklyTotals(state, weeks).map((week) => week.done);
    case "xp":
      return weeklyXp(state, weeks).map((week) => week.xp);
    case "active":
      return weeklyActiveDays(state, weeks).map((week) => week.days);
  }
}

const average = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / Math.max(1, values.length);

/** The last four finished weeks against the four before them; this week is still moving. */
function monthOverMonth(trend: Trend, values: number[]) {
  const finished = values.slice(0, -1);
  const recent = average(finished.slice(-4));
  const change = Math.round(recent - average(finished.slice(-8, -4)));
  const sentence =
    change === 0
      ? "Steady on the month before"
      : `${change > 0 ? "Up" : "Down"} ${trend.change(Math.abs(change))} on the month before`;
  return { recent: Math.round(recent), sentence };
}

export function DialsGrowth() {
  const { state } = useStudy();
  const stats = records(state);
  const level = levelProgress(state);
  return (
    <Screen title="Growth" large trailing={<ProfileButton />}>
      <p className="px-4 text-[15px] text-muted-foreground">Four-week averages. Tap one for the full trend.</p>
      <div className="mx-4 mt-3 grid grid-cols-2 gap-2">
        {TRENDS.map((trend) => (
          <TrendTile key={trend.key} trend={trend} values={trendValues(state, trend.key, 12)} />
        ))}
      </div>

      <Section title="Level">
        <div className="mx-4 flex items-center gap-4 rounded-[24px] bg-card p-4">
          <Ring value={level.value} target={level.target} size={64} stroke={7} label={`Level ${level.level} progress`}>
            <span className="type-stat text-[20px]">{level.level}</span>
          </Ring>
          <div className="min-w-0">
            <div className="type-item text-[16px]">{formatNumber(level.target - level.value)} XP to Level {level.level + 1}</div>
            <div className="text-[13px] text-muted-foreground">{formatNumber(level.total)} XP all time</div>
          </div>
        </div>
      </Section>

      <Section title="Records">
        <div className="mx-4 grid grid-cols-2 gap-2">
          <Stat className="rounded-[18px] bg-card p-3.5" label="Longest streak" value={`${stats.bestStreakDays} days`} />
          <Stat className="rounded-[18px] bg-card p-3.5" label="Best week" value={`${stats.bestWeekPct}%`} />
          <Stat className="rounded-[18px] bg-card p-3.5" label="Sessions" value={formatNumber(stats.lifetimeSessions)} />
          <Stat className="rounded-[18px] bg-card p-3.5" label="Goals finished" value={stats.goalsFinished} />
        </div>
      </Section>
    </Screen>
  );
}

function TrendTile({ trend, values }: { trend: Trend; values: number[] }) {
  const nav = useMobileNav();
  const { recent, sentence } = monthOverMonth(trend, values);
  return (
    <Tile
      label={`${trend.title}: ${trend.format(recent)}. ${sentence}`}
      onPress={() => nav.push("trend", { metric: trend.key })}
      className="bg-card p-3.5"
    >
      <div className="text-[13px] font-medium text-muted-foreground">{trend.title}</div>
      <div className="type-stat mt-1 text-[22px] leading-tight tabular-nums">{trend.format(recent)}</div>
      <Sparkline values={values} width={132} height={32} area className="mt-2" label={`${trend.title}, last 12 weeks`} />
      <div className="mt-2 text-[12px] leading-snug text-muted-foreground">{sentence}</div>
    </Tile>
  );
}

export function TrendScreen({ metric }: { metric: TrendKey }) {
  const { state } = useStudy();
  const trend = TRENDS.find((item) => item.key === metric) ?? TRENDS[0];
  const { recent, sentence } = monthOverMonth(trend, trendValues(state, trend.key, 12));
  const ranges = [
    { key: "3m", label: "3M", weeks: 12 },
    { key: "6m", label: "6M", weeks: 26 },
  ].map(({ key, label, weeks }) => ({
    key,
    label,
    values: trendValues(state, trend.key, weeks),
    labels: recentWeeks(weeks).map(weekOfLabel),
  }));
  return (
    <Screen title={trend.title}>
      <div className="px-4 pt-1">
        <div className="text-[13px] text-muted-foreground">Four-week average</div>
        <div className="type-figure text-[44px] leading-none tabular-nums">{trend.format(recent)}</div>
        <p className="mt-2 text-[16px]">{sentence}.</p>
      </div>
      <Section title="Trend">
        <TrendPanel ranges={ranges} format={trend.format} label={`${trend.title} by week`} floor={0} />
      </Section>
      <Section title="How it works">
        <p className="px-4 text-[15px] leading-relaxed text-muted-foreground">{trend.about}</p>
      </Section>
    </Screen>
  );
}
