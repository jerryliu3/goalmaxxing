"use client";

import { useState } from "react";
import { Award, Zap } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatNumber, ProfileButton } from "@/features/ux-mobile/kit/blocks";
import { Bars } from "@/features/ux-mobile/kit/charts";
import { categoryInk } from "@/features/ux-mobile/kit/color";
import { ListGroup, ProgressBar, Section, Stat } from "@/features/ux-mobile/kit/primitives";
import { Screen } from "@/features/ux-mobile/kit/screen";
import { formatDate } from "@/features/ux-mobile/format";
import { levelProgress, medalProgress, records, weeklyTotals, weeklyXp } from "@/features/ux-mobile/model";
import { STUDY_MEDALS } from "@/features/ux-mobile/seed";
import { useStudy } from "@/features/ux-mobile/study-state";

export function PathGrowth() {
  const { state } = useStudy();
  const level = levelProgress(state);
  const stats = records(state);

  return (
    <Screen title="Growth" large trailing={<ProfileButton />}>
      <div className="mx-4 mt-2 rounded-[24px] bg-card p-4">
        <div className="flex items-center gap-3">
          <span className="grid size-12 place-items-center rounded-2xl bg-primary text-primary-foreground">
            <Zap className="size-6" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <div className="type-heading text-[20px]">Level {level.level}</div>
            <div className="text-[13px] tabular-nums text-muted-foreground">
              {formatNumber(level.target - level.value)} XP to Level {level.level + 1}
            </div>
          </div>
        </div>
        <ProgressBar value={level.value} target={level.target} label="Level progress" className="mt-3 h-2.5" />
      </div>

      <Section title="Weekly streak">
        <div className="mx-4 rounded-[24px] bg-card p-4">
          <div className="type-item text-[17px]">{stats.activeWeeks} weeks in a row</div>
          <p className="text-[14px] text-muted-foreground">Every week with at least one session keeps it alive.</p>
          <StreakWeeks className="mt-3" />
        </div>
      </Section>

      <Section title="Records">
        <div className="mx-4 grid grid-cols-2 gap-3">
          <RecordTile label="Longest streak" value={`${stats.bestStreakDays} days`} />
          <RecordTile label="Best week" value={`${stats.bestWeekPct}%`} />
          <RecordTile label="Goals finished" value={String(stats.goalsFinished)} />
          <RecordTile label="Sessions" value={formatNumber(stats.lifetimeSessions)} />
        </div>
      </Section>

      <Section title="Achievements">
        <ListGroup>
          {STUDY_MEDALS.map((medal) => {
            const progress = medalProgress(state, medal);
            return (
              <div key={medal.id} className="flex items-center gap-3 px-4 py-3">
                <span
                  className={cn(
                    "grid size-11 shrink-0 place-items-center rounded-2xl",
                    medal.earnedOn ? "text-primary-foreground" : "bg-muted text-muted-foreground"
                  )}
                  style={medal.earnedOn ? { backgroundColor: medal.category ? categoryInk(medal.category) : "var(--primary)" } : undefined}
                >
                  <Award className="size-5" aria-hidden />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="type-item truncate text-[16px]">{medal.label}</div>
                  {progress ? (
                    <>
                      <ProgressBar value={progress.value} target={progress.target} label={`${medal.label} progress`} className="mt-1.5" />
                      <div className="mt-1 text-[12px] tabular-nums text-muted-foreground">
                        {formatNumber(Math.min(progress.value, progress.target))} of {formatNumber(progress.target)}
                      </div>
                    </>
                  ) : (
                    <div className="text-[13px] text-muted-foreground">
                      {medal.earnedOn ? `Earned ${formatDate(medal.earnedOn, "MMM d")}` : medal.detail}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </ListGroup>
      </Section>

      <WeeklyXp />
    </Screen>
  );
}

function RecordTile({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-[20px] bg-card p-3.5">
      <Stat label={label} value={value} />
    </div>
  );
}

/** Twelve weeks, one square each; this week is ringed. */
export function StreakWeeks({ className }: { className?: string }) {
  const { state } = useStudy();
  const weeks = weeklyTotals(state, 12);
  return (
    <div className={className}>
      <div className="grid grid-cols-12 gap-1.5" aria-hidden>
        {weeks.map((week, index) => (
          <span
            key={week.weekStart}
            className={cn(
              "aspect-square rounded-md",
              week.done > 0 ? "bg-primary" : "bg-muted",
              index === weeks.length - 1 && "ring-2 ring-foreground ring-offset-2 ring-offset-card"
            )}
          />
        ))}
      </div>
      <div className="mt-1.5 flex justify-between text-[11px] text-muted-foreground">
        <span>{formatDate(weeks[0].weekStart, "MMM d")}</span>
        <span>This week</span>
      </div>
    </div>
  );
}

function WeeklyXp() {
  const { state } = useStudy();
  const weeks = weeklyXp(state, 8);
  const [selected, setSelected] = useState(weeks[weeks.length - 1].weekStart);
  const index = weeks.findIndex((week) => week.weekStart === selected);
  const picked = weeks[index];
  const before = index > 0 ? weeks[index - 1] : null;
  const isCurrent = index === weeks.length - 1;

  return (
    <Section title="Weekly XP">
      <div className="mx-4 rounded-[24px] bg-card p-4">
        <div className="text-[13px] text-muted-foreground">
          {isCurrent ? "This week so far" : `Week of ${formatDate(picked.weekStart, "MMM d")}`}
        </div>
        <div className="type-figure text-[28px] leading-tight tabular-nums">{formatNumber(picked.xp)} XP</div>
        <p className="text-[13px] text-muted-foreground">
          {before
            ? picked.xp >= before.xp
              ? `${formatNumber(picked.xp - before.xp)} more than the week before`
              : `${formatNumber(before.xp - picked.xp)} less than the week before`
            : "The first week in view"}
        </p>
        <Bars
          className="mt-4"
          height={110}
          selected={selected}
          onSelect={setSelected}
          data={weeks.map((week, weekIndex) => ({
            key: week.weekStart,
            label: weekIndex === weeks.length - 1 ? "Now" : formatDate(week.weekStart, "d"),
            value: week.xp,
            ariaLabel: `Week of ${formatDate(week.weekStart, "MMM d")}: ${week.xp} XP`,
          }))}
        />
      </div>
    </Section>
  );
}
