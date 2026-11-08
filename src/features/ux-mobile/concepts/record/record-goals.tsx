"use client";

import { Plus } from "lucide-react";
import { CoachButton, GoalPlanList, SessionRow } from "@/features/ux-mobile/kit/blocks";
import { Bars } from "@/features/ux-mobile/kit/charts";
import { categoryInk } from "@/features/ux-mobile/kit/color";
import { useMobileNav } from "@/features/ux-mobile/kit/nav-context";
import { GoalGlyph, IconButton, ListGroup, ListRow, ProgressBar, Section, Tile } from "@/features/ux-mobile/kit/primitives";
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
  type StudyState,
} from "@/features/ux-mobile/model";
import { STUDY_GOALS, type StudyGoal } from "@/features/ux-mobile/seed";
import { useStudy } from "@/features/ux-mobile/study-state";

function goalStats(state: StudyState, goal: StudyGoal) {
  const week = goalWeek(state, goal.id);
  return [
    { label: "This week", value: `${week.done}/${week.planned}` },
    { label: "Streak", value: `${goalStreakWeeks(state, goal)} wk` },
    { label: "All time", value: String(goalLifetime(state, goal.id)) },
  ];
}

export function RecordGoals() {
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
      <div className="mt-2 space-y-3">
        {STUDY_GOALS.map((goal) => (
          <GoalCard key={goal.id} goal={goal} />
        ))}
      </div>
    </Screen>
  );
}

function GoalCard({ goal }: { goal: StudyGoal }) {
  const { state } = useStudy();
  const nav = useMobileNav();
  const week = goalWeek(state, goal.id);
  const series = goalWeeklySeries(state, goal.id, 8);
  return (
    <Tile
      label={`${goal.title}: ${week.done} of ${week.planned} this week`}
      onPress={() => nav.push("goal", { id: goal.id })}
      className="mx-4 bg-card p-4"
    >
      <div className="flex items-center gap-3">
        <GoalGlyph goal={goal} size={40} />
        <div className="min-w-0">
          <div className="type-item truncate text-[17px]">{goal.title}</div>
          <div className="text-[13px] text-muted-foreground">{cadenceLabel(goal)}</div>
        </div>
      </div>
      <div className="mt-3 flex items-end gap-4">
        <div className="grid flex-1 grid-cols-3 gap-2">
          {goalStats(state, goal).map((stat) => (
            <div key={stat.label}>
              <div className="text-[12px] text-muted-foreground">{stat.label}</div>
              <div className="type-stat text-[18px] tabular-nums">{stat.value}</div>
            </div>
          ))}
        </div>
        <Bars
          className="w-[92px]"
          height={34}
          color={categoryInk(goal.category)}
          data={series.map((item) => ({ key: item.weekStart, label: "", value: item.done }))}
        />
      </div>
    </Tile>
  );
}

/** Longest run of weeks that met the cadence, across the last year. */
function bestStreakWeeks(state: StudyState, goal: StudyGoal) {
  const target = goal.cadence?.per === "week" ? goal.cadence.count : 1;
  let best = 0;
  let run = 0;
  for (const week of goalWeeklySeries(state, goal.id, 52)) {
    run = week.planned > 0 && week.done >= Math.min(target, week.planned) ? run + 1 : 0;
    best = Math.max(best, run);
  }
  return best;
}

export function RecordGoalScreen({ goalId }: { goalId: string }) {
  const { state } = useStudy();
  const goal = goalById(goalId);
  const splits = goalWeeklySeries(state, goalId, 8).reverse();
  const year = goalWeeklySeries(state, goalId, 52);
  const next = goalNext(state, goalId);
  const ink = categoryInk(goal.category);
  const bestWeek = year.reduce((best, week) => Math.max(best, week.done), 0);
  const efforts = [
    { label: "Longest streak", value: `${bestStreakWeeks(state, goal)} weeks` },
    { label: "Best week", value: `${bestWeek} sessions` },
    { label: "Started", value: formatDate(goal.startedOn, "MMM d, yyyy") },
  ];

  return (
    <Screen title={goal.title} trailing={<CoachButton question={`How is ${goal.title} going?`} />}>
      <div className="mx-4 mt-1 grid grid-cols-3 gap-2">
        {goalStats(state, goal).map((stat) => (
          <div key={stat.label} className="rounded-[18px] bg-card px-3 py-3">
            <div className="text-[12px] text-muted-foreground">{stat.label}</div>
            <div className="type-stat text-[20px] tabular-nums">{stat.value}</div>
          </div>
        ))}
      </div>

      <Section title="Weekly splits">
        <ListGroup>
          {splits.map((week) => (
            <div key={week.weekStart} className="flex items-center gap-3 px-4 py-2.5">
              <span className="w-[112px] shrink-0 text-[14px]">{weekOfLabel(week.weekStart)}</span>
              <ProgressBar
                value={week.done}
                target={Math.max(1, week.planned)}
                color={ink}
                label={`${weekOfLabel(week.weekStart)}: ${week.done} of ${week.planned}`}
                className="flex-1"
              />
              <span className="w-10 shrink-0 text-right text-[14px] tabular-nums">
                {week.done}/{week.planned}
              </span>
            </div>
          ))}
        </ListGroup>
      </Section>

      <Section title="Best efforts">
        <ListGroup>
          {efforts.map((effort) => (
            <ListRow
              key={effort.label}
              title={effort.label}
              chevron={false}
              trailing={<span className="text-[15px] tabular-nums text-muted-foreground">{effort.value}</span>}
            />
          ))}
        </ListGroup>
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
