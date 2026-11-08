"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { CoachButton, GoalPlanList, SessionRow } from "@/features/ux-mobile/kit/blocks";
import { Bars, Pips, Sparkline } from "@/features/ux-mobile/kit/charts";
import { categoryInk } from "@/features/ux-mobile/kit/color";
import { useMobileNav } from "@/features/ux-mobile/kit/nav-context";
import { GoalGlyph, IconButton, ListGroup, ListRow, Section, Stat } from "@/features/ux-mobile/kit/primitives";
import { Screen } from "@/features/ux-mobile/kit/screen";
import { formatDate, weekOfLabel } from "@/features/ux-mobile/format";
import {
  cadenceLabel,
  goalById,
  goalLifetime,
  goalNext,
  goalStreakWeeks,
  goalWeek,
  goalWeeklySeries,
} from "@/features/ux-mobile/model";
import { STUDY_GOALS, type StudyGoal } from "@/features/ux-mobile/seed";
import { useStudy } from "@/features/ux-mobile/study-state";

export function DialsGoals() {
  const nav = useMobileNav();
  return (
    <Screen
      title="Goals"
      large
      trailing={
        <IconButton label="New goal" variant="tinted" onClick={() => nav.openSheet("new-goal")}>
          <Plus className="size-5" />
        </IconButton>
      }
    >
      <p className="px-4 text-[15px] text-muted-foreground">This week, and the last eight.</p>
      <ListGroup className="mt-3">
        {STUDY_GOALS.map((goal) => (
          <GoalMetricRow key={goal.id} goal={goal} />
        ))}
      </ListGroup>
    </Screen>
  );
}

function GoalMetricRow({ goal }: { goal: StudyGoal }) {
  const { state } = useStudy();
  const nav = useMobileNav();
  const week = goalWeek(state, goal.id);
  const series = goalWeeklySeries(state, goal.id, 8);
  const ink = categoryInk(goal.category);
  return (
    <ListRow
      leading={<GoalGlyph goal={goal} size={40} />}
      title={goal.title}
      subtitle={
        <span className="flex items-center gap-2">
          {cadenceLabel(goal)}
          {week.planned > 0 ? <Pips done={week.done} total={week.planned} size={6} color={ink} /> : null}
        </span>
      }
      trailing={<Sparkline values={series.map((item) => item.done)} color={ink} label={`${goal.title}, last 8 weeks`} />}
      onPress={() => nav.push("goal", { id: goal.id })}
    />
  );
}

export function DialsGoalScreen({ goalId }: { goalId: string }) {
  const { state } = useStudy();
  const goal = goalById(goalId);
  const week = goalWeek(state, goalId);
  const series = goalWeeklySeries(state, goalId, 12);
  const latest = series[series.length - 1].weekStart;
  const [selected, setSelected] = useState(latest);
  const picked = series.find((item) => item.weekStart === selected) ?? series[series.length - 1];
  const target = goal.cadence?.per === "week" ? goal.cadence.count : undefined;
  const next = goalNext(state, goalId);
  const ink = categoryInk(goal.category);

  return (
    <Screen title={goal.title} trailing={<CoachButton question={`How is ${goal.title} going?`} />}>
      <div className="mx-4 mt-1 grid grid-cols-3 gap-2">
        <Stat className="rounded-[18px] bg-card px-3 py-3" label="This week" value={`${week.done}/${week.planned}`} />
        <Stat className="rounded-[18px] bg-card px-3 py-3" label="Streak" value={`${goalStreakWeeks(state, goal)} wk`} />
        <Stat className="rounded-[18px] bg-card px-3 py-3" label="All time" value={goalLifetime(state, goalId)} />
      </div>

      <Section title="Last 12 weeks">
        <div className="mx-4 rounded-[24px] bg-card p-4">
          <div className="mb-3" aria-live="polite">
            <div className="text-[13px] text-muted-foreground">{weekOfLabel(picked.weekStart)}</div>
            <div className="type-stat text-[22px] tabular-nums">
              {picked.done} of {picked.planned}
              {target ? <span className="text-[15px] text-muted-foreground"> · target {target}</span> : null}
            </div>
          </div>
          <Bars
            data={series.map((item, index) => ({
              key: item.weekStart,
              label: (series.length - 1 - index) % 4 === 0 ? formatDate(item.weekStart, "MMM d") : "",
              value: item.done,
              target,
              ariaLabel: `${weekOfLabel(item.weekStart)}: ${item.done} of ${item.planned}`,
            }))}
            selected={selected}
            onSelect={setSelected}
            color={ink}
          />
        </div>
      </Section>

      {next ? (
        <Section title="Up next">
          <ListGroup>
            <SessionRow session={next} />
          </ListGroup>
        </Section>
      ) : null}

      <Section title="The plan">
        <GoalPlanList goal={goal} />
      </Section>
    </Screen>
  );
}
