"use client";

import { useState } from "react";
import { Zap } from "lucide-react";
import { MedalList, RecordGrid, StreakWeeks } from "@/features/ux-mobile/kit/achievements";
import { formatNumber, ProfileButton } from "@/features/ux-mobile/kit/blocks";
import { Bars } from "@/features/ux-mobile/kit/charts";
import { ProgressBar, Section } from "@/features/ux-mobile/kit/primitives";
import { Screen } from "@/features/ux-mobile/kit/screen";
import { formatDate } from "@/features/ux-mobile/format";
import { levelProgress, records, weeklyXp } from "@/features/ux-mobile/model";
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
        <RecordGrid />
      </Section>

      <Section title="Achievements">
        <MedalList />
      </Section>

      <WeeklyXp />
    </Screen>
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
