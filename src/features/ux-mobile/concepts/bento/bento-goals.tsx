"use client";

import { useState } from "react";
import { Check, Flag } from "lucide-react";
import { CoachButton, GoalPlanList, ProfileButton, SessionRow } from "@/features/ux-mobile/kit/blocks";
import { Bars, Ring, Sparkline } from "@/features/ux-mobile/kit/charts";
import { categoryInk } from "@/features/ux-mobile/kit/color";
import { useMobileNav } from "@/features/ux-mobile/kit/nav-context";
import { GoalGlyph, ListGroup, ListRow, Section, Stat, Tile } from "@/features/ux-mobile/kit/primitives";
import { Screen } from "@/features/ux-mobile/kit/screen";
import { formatDate, weekOfLabel } from "@/features/ux-mobile/format";
import {
  cadenceLabel,
  goalById,
  goalLifetime,
  goalStreakWeeks,
  goalWeek,
  goalWeeklySeries,
} from "@/features/ux-mobile/model";
import { STUDY_GOALS, STUDY_WEEK_START, type StudyGoal } from "@/features/ux-mobile/seed";
import { useStudy } from "@/features/ux-mobile/study-state";

/** Goals as tiles: this week's ring and the last eight weeks at a glance. */
export function BentoGoals() {
  return (
    <Screen title="Goals" large trailing={<ProfileButton />}>
      <div className="mx-4 mt-2 grid grid-cols-2 gap-3">
        {STUDY_GOALS.map((goal) => (
          <GoalTile key={goal.id} goal={goal} />
        ))}
      </div>
    </Screen>
  );
}

function GoalTile({ goal }: { goal: StudyGoal }) {
  const { state } = useStudy();
  const nav = useMobileNav();
  const week = goalWeek(state, goal.id);
  const ink = categoryInk(goal.category);
  return (
    <Tile
      label={`${goal.title}: ${week.done} of ${week.planned} this week`}
      onPress={() => nav.push("goal", { id: goal.id })}
      className="h-[172px] bg-card p-4"
    >
      <div className="flex h-full flex-col">
        <Ring value={week.done} target={Math.max(1, week.planned)} size={52} stroke={6} color={ink} label={`${goal.title} this week`}>
          <GoalGlyph goal={goal} size={30} />
        </Ring>
        <div className="type-item mt-2 truncate text-[16px]">{goal.title}</div>
        <div className="truncate text-[12px] text-muted-foreground">
          {cadenceLabel(goal)} · {week.done} of {week.planned}
        </div>
        {goal.kind === "goal" ? (
          <Sparkline
            values={goalWeeklySeries(state, goal.id, 8).map((point) => point.done)}
            width={132}
            height={28}
            color={ink}
            label={`${goal.title}, last eight weeks`}
            className="mt-auto w-full"
          />
        ) : null}
      </div>
    </Tile>
  );
}

/** A goal tile, opened: weekly bars you can tap, then the week, milestones, and plan. */
export function BentoGoalScreen({ goalId }: { goalId: string }) {
  const { state } = useStudy();
  const goal = goalById(goalId);
  const week = goalWeek(state, goalId);
  const series = goalWeeklySeries(state, goalId, 12);
  const [selected, setSelected] = useState(STUDY_WEEK_START);
  const picked = series.find((point) => point.weekStart === selected) ?? series[series.length - 1];
  const ink = categoryInk(goal.category);

  return (
    <Screen title={goal.title} trailing={<CoachButton question={`How is ${goal.title} going?`} />}>
      <div className="flex items-center gap-5 px-4 pt-1">
        <Ring value={week.done} target={Math.max(1, week.planned)} size={96} stroke={10} color={ink} label={`${goal.title} this week`}>
          <span className="type-stat text-[22px] leading-none tabular-nums">{week.done}</span>
          <span className="text-[12px] text-muted-foreground">of {week.planned}</span>
        </Ring>
        <div className="flex gap-6">
          <Stat label="Weeks on cadence" value={goalStreakWeeks(state, goal)} />
          <Stat label="All time" value={goalLifetime(state, goal.id)} />
        </div>
      </div>

      {goal.kind === "goal" ? (
        <Section title="Weekly">
          <div className="px-4">
            <p className="text-[15px]" aria-live="polite">
              <span className="font-semibold">{weekOfLabel(picked.weekStart)}</span>{" "}
              <span className="text-muted-foreground">
                {picked.done} of {picked.planned}
              </span>
            </p>
            <Bars
              data={series.map((point) => ({
                key: point.weekStart,
                label: formatDate(point.weekStart, "d"),
                value: point.done,
                target: point.planned,
                ariaLabel: `${weekOfLabel(point.weekStart)}: ${point.done} of ${point.planned}`,
              }))}
              selected={selected}
              onSelect={setSelected}
              color={ink}
              height={130}
              className="mt-3"
            />
          </div>
        </Section>
      ) : null}

      {week.sessions.length > 0 ? (
        <Section title="This week">
          <ListGroup>
            {week.sessions.map((session) => (
              <SessionRow key={session.id} session={session} />
            ))}
          </ListGroup>
        </Section>
      ) : null}

      {goal.milestones.length > 0 ? (
        <Section title="Milestones">
          <ListGroup>
            {goal.milestones.map((milestone) => (
              <ListRow
                key={milestone.id}
                leading={
                  milestone.done ? (
                    <Check className="size-5" style={{ color: ink }} aria-hidden />
                  ) : (
                    <Flag className="size-5 text-muted-foreground" aria-hidden />
                  )
                }
                title={milestone.label}
                subtitle={formatDate(milestone.date, "MMM d")}
                chevron={false}
              />
            ))}
          </ListGroup>
        </Section>
      ) : null}

      <Section title="The plan">
        <GoalPlanList goal={goal} />
      </Section>
    </Screen>
  );
}
