"use client";

import { ArrowDownRight, ArrowRight, ArrowUpRight, Award, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { ProfileButton } from "@/features/ux-mobile/kit/blocks";
import { Bars } from "@/features/ux-mobile/kit/charts";
import { categoryInk } from "@/features/ux-mobile/kit/color";
import { useMobileNav } from "@/features/ux-mobile/kit/nav-context";
import { ListGroup, ListRow, ProgressBar, Section, Tile } from "@/features/ux-mobile/kit/primitives";
import { Screen } from "@/features/ux-mobile/kit/screen";
import { formatDate, weekOfLabel } from "@/features/ux-mobile/format";
import {
  compareRecent,
  medalProgress,
  percentOf,
  records,
  weeklyActiveDays,
  weeklyTotals,
  weeklyXp,
  type StudyState,
} from "@/features/ux-mobile/model";
import { STUDY_MEDALS } from "@/features/ux-mobile/seed";
import { useStudy } from "@/features/ux-mobile/study-state";

type TrendKey = "sessions" | "days" | "rate" | "xp";

const TRENDS: { key: TrendKey; title: string; unit: string; format: (value: number) => string }[] = [
  { key: "sessions", title: "Sessions a week", unit: "a week", format: (value) => value.toFixed(1) },
  { key: "days", title: "Active days", unit: "days a week", format: (value) => value.toFixed(1) },
  { key: "rate", title: "On plan", unit: "of planned", format: (value) => `${Math.round(value)}%` },
  { key: "xp", title: "XP a week", unit: "XP a week", format: (value) => Math.round(value).toLocaleString("en-US") },
];

const RECENT_WEEKS = 4;
const FULL_WEEKS = 12;

/** Full weeks only, oldest first: this week counts once it ends. */
function trendWeeks(state: StudyState, key: TrendKey) {
  const weeks = FULL_WEEKS + 1;
  switch (key) {
    case "sessions":
      return weeklyTotals(state, weeks).map((week) => ({ weekStart: week.weekStart, value: week.done })).slice(0, -1);
    case "days":
      return weeklyActiveDays(state, weeks).map((week) => ({ weekStart: week.weekStart, value: week.days })).slice(0, -1);
    case "rate":
      return weeklyTotals(state, weeks)
        .map((week) => ({ weekStart: week.weekStart, value: percentOf(week.done, week.planned) }))
        .slice(0, -1);
    case "xp":
      return weeklyXp(state, weeks).map((week) => ({ weekStart: week.weekStart, value: week.xp })).slice(0, -1);
  }
}

function trendOf(state: StudyState, key: TrendKey) {
  const spec = TRENDS.find((trend) => trend.key === key)!;
  const weeks = trendWeeks(state, key);
  const { recent, earlier, change } = compareRecent(
    weeks.map((week) => week.value),
    RECENT_WEEKS
  );
  const direction = Math.abs(change) < Math.max(earlier, 1) * 0.05 ? "steady" : change > 0 ? "up" : "down";
  const versus = direction === "steady" ? "about the same as" : `${direction} from`;
  return {
    ...spec,
    weeks,
    recent,
    earlier,
    direction,
    sentence: `${spec.format(recent)} ${spec.unit} lately, ${versus} ${spec.format(earlier)}.`,
  };
}

const DIRECTION_ICON: Record<string, LucideIcon> = { up: ArrowUpRight, down: ArrowDownRight, steady: ArrowRight };

/** Trends as sentences you can open, then awards and records. */
export function BentoGrowth() {
  const { state } = useStudy();
  const nav = useMobileNav();
  const stats = records(state);
  const rows: [string, string][] = [
    ["Current streak", `${stats.currentStreakDays} days`],
    ["Best streak", `${stats.bestStreakDays} days`],
    ["Best week", `${stats.bestWeekPct}%`],
    ["Weeks active in a row", String(stats.activeWeeks)],
    ["Goals finished", String(stats.goalsFinished)],
    ["Lifetime sessions", stats.lifetimeSessions.toLocaleString("en-US")],
  ];

  return (
    <Screen title="Growth" large trailing={<ProfileButton />}>
      <Section title="Trends" className="mt-3">
        <div className="mx-4 grid grid-cols-2 gap-3">
          {TRENDS.map(({ key }) => {
            const trend = trendOf(state, key);
            const Icon = DIRECTION_ICON[trend.direction];
            const top = Math.max(trend.recent, trend.earlier, 1);
            return (
              <Tile
                key={key}
                label={`${trend.title}: ${trend.sentence}`}
                onPress={() => nav.push("trend", { key })}
                className="h-[168px] bg-card p-4"
              >
                <div className="flex h-full flex-col">
                  <div className="flex items-center gap-1.5 text-[14px] font-semibold">
                    <Icon className={cn("size-4", trend.direction === "down" && "text-recover")} aria-hidden />
                    {trend.title}
                  </div>
                  <p className="mt-1 line-clamp-3 text-[13px] text-muted-foreground">{trend.sentence}</p>
                  <div className="mt-auto space-y-1.5" aria-hidden>
                    <span className="block h-2 rounded-full bg-muted-foreground/40" style={{ width: `${(trend.earlier / top) * 100}%` }} />
                    <span className="block h-2 rounded-full bg-primary" style={{ width: `${(trend.recent / top) * 100}%` }} />
                  </div>
                </div>
              </Tile>
            );
          })}
        </div>
      </Section>

      <Section title="Awards">
        <div className="mx-4 grid grid-cols-2 gap-3">
          {STUDY_MEDALS.map((medal) => {
            const progress = medalProgress(state, medal);
            return (
              <div key={medal.id} className="rounded-[22px] bg-card p-4" role="group" aria-label={medal.label}>
                <Award
                  className={cn("size-7", !medal.earnedOn && "text-muted-foreground")}
                  style={medal.earnedOn && medal.category ? { color: categoryInk(medal.category) } : undefined}
                  aria-hidden
                />
                <div className="type-item mt-2 text-[15px] leading-tight">{medal.label}</div>
                <div className="text-[12px] text-muted-foreground">
                  {medal.earnedOn ? `Earned ${formatDate(medal.earnedOn, "MMM d")}` : medal.detail}
                </div>
                {!medal.earnedOn && progress ? (
                  <>
                    <ProgressBar value={progress.value} target={progress.target} label={`${medal.label} progress`} className="mt-2" />
                    <div className="mt-1 text-[12px] tabular-nums text-muted-foreground">
                      {progress.value.toLocaleString("en-US")} of {progress.target.toLocaleString("en-US")}
                    </div>
                  </>
                ) : null}
              </div>
            );
          })}
        </div>
      </Section>

      <Section title="Records">
        <ListGroup>
          {rows.map(([label, value]) => (
            <ListRow
              key={label}
              title={label}
              chevron={false}
              trailing={<span className="text-[15px] tabular-nums text-muted-foreground">{value}</span>}
            />
          ))}
        </ListGroup>
      </Section>
    </Screen>
  );
}

/** One trend, opened: twelve full weeks with the recent four in color. */
export function BentoTrendScreen({ trendKey }: { trendKey: string }) {
  const { state } = useStudy();
  const trend = trendOf(state, (TRENDS.some((item) => item.key === trendKey) ? trendKey : "sessions") as TrendKey);
  const firstRecent = trend.weeks.length - RECENT_WEEKS;

  return (
    <Screen title={trend.title}>
      <p className="px-4 pt-1 text-[20px] leading-snug">{trend.sentence}</p>
      <Bars
        data={trend.weeks.map((week, index) => ({
          key: week.weekStart,
          label: formatDate(week.weekStart, "d"),
          value: week.value,
          segments: [
            {
              key: "value",
              value: week.value,
              color: index >= firstRecent ? "var(--primary)" : "color-mix(in oklab, var(--muted-foreground) 45%, transparent)",
            },
          ],
          ariaLabel: `${weekOfLabel(week.weekStart)}: ${trend.format(week.value)}`,
        }))}
        height={170}
        className="mt-6 px-4"
      />
      <p className="mt-4 px-4 text-[13px] text-muted-foreground">
        The last {RECENT_WEEKS} full weeks against the {FULL_WEEKS - RECENT_WEEKS} before them. This week counts once it
        ends.
      </p>
    </Screen>
  );
}
