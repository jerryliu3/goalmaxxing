"use client";

import { useState, type ReactNode } from "react";
import { Check, Flag } from "lucide-react";
import { getGoalCategoryLabel } from "@/lib/goals/category";
import { CoachButton, GoalPlanList, ProfileButton, SessionRow } from "@/features/ux-mobile/kit/blocks";
import { ScrubChart, Sparkline } from "@/features/ux-mobile/kit/charts";
import { categoryInk } from "@/features/ux-mobile/kit/color";
import { useMobileNav } from "@/features/ux-mobile/kit/nav-context";
import { Chip, ChipRow, GoalGlyph, ListGroup, ListRow, Section, Tile } from "@/features/ux-mobile/kit/primitives";
import { Screen } from "@/features/ux-mobile/kit/screen";
import { daysBetween, formatDate, weekOfLabel, weekStartOf } from "@/features/ux-mobile/format";
import { cadenceLabel, EFFORT_LABEL, goalById, goalProfile, goalWeek } from "@/features/ux-mobile/model";
import { STUDY_GOALS, STUDY_TODAY, type Effort, type StudyGoal } from "@/features/ux-mobile/seed";
import { useStudy } from "@/features/ux-mobile/study-state";

const EFFORTS: Effort[] = ["easy", "medium", "hard"];

function sessionsText(count: number) {
  return `${count} ${count === 1 ? "session" : "sessions"}`;
}

function MetaChip({ children }: { children: ReactNode }) {
  return <span className="rounded-full bg-muted px-2.5 py-1 text-[12px] font-medium">{children}</span>;
}

export function TerrainGoals() {
  const nav = useMobileNav();
  const [effort, setEffort] = useState<Effort | "all">("all");
  const trails = STUDY_GOALS.filter((goal) => goal.kind === "goal" && (effort === "all" || goal.effort === effort));
  const tasks = STUDY_GOALS.filter((goal) => goal.kind === "task");

  return (
    <Screen title="Trails" large trailing={<ProfileButton />}>
      <ChipRow>
        <Chip selected={effort === "all"} onClick={() => setEffort("all")}>
          All
        </Chip>
        {EFFORTS.map((key) => (
          <Chip key={key} selected={effort === key} onClick={() => setEffort(key)}>
            {EFFORT_LABEL[key]}
          </Chip>
        ))}
      </ChipRow>
      <div className="mt-3 space-y-3 px-4">
        {trails.map((goal) => (
          <TrailCard key={goal.id} goal={goal} />
        ))}
      </div>
      {effort === "all" && tasks.length > 0 ? (
        <Section title="Tasks">
          <ListGroup>
            {tasks.map((task) => (
              <ListRow
                key={task.id}
                leading={<GoalGlyph goal={task} size={36} />}
                title={task.title}
                subtitle={cadenceLabel(task)}
                onPress={() => nav.push("goal", { id: task.id })}
              />
            ))}
          </ListGroup>
        </Section>
      ) : null}
    </Screen>
  );
}

function TrailCard({ goal }: { goal: StudyGoal }) {
  const { state } = useStudy();
  const nav = useMobileNav();
  const profile = goalProfile(state, goal);
  const total = profile[profile.length - 1].total;
  const week = goalWeek(state, goal.id);
  return (
    <Tile label={`${goal.title} trail`} onPress={() => nav.push("goal", { id: goal.id })} className="bg-card p-4">
      <div className="flex items-center gap-3">
        <GoalGlyph goal={goal} size={44} />
        <div className="min-w-0 flex-1">
          <div className="type-item truncate text-[17px]">{goal.title}</div>
          <div className="text-[13px] text-muted-foreground">
            {getGoalCategoryLabel(goal.category, goal.category)} · since {formatDate(goal.startedOn, "MMM d")}
          </div>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-1.5">
        <MetaChip>{EFFORT_LABEL[goal.effort]}</MetaChip>
        <MetaChip>{cadenceLabel(goal)}</MetaChip>
        <MetaChip>{sessionsText(total)}</MetaChip>
      </div>
      <Sparkline
        values={profile.map((point) => point.total)}
        area
        width={329}
        height={56}
        color={categoryInk(goal.category)}
        label={`${goal.title}: ${sessionsText(total)} to date`}
        className="mt-3 w-full"
      />
      <div className="mt-1.5 flex justify-between text-[12px] text-muted-foreground">
        <span>{formatDate(goal.startedOn, "MMM d")}</span>
        <span>
          This week {week.done} of {week.planned}
        </span>
      </div>
    </Tile>
  );
}

/** The trail page: scrub the climb so far, with passed milestones marked and the next ones ahead. */
export function TerrainTrailScreen({ goalId }: { goalId: string }) {
  const { state } = useStudy();
  const goal = goalById(goalId);
  const week = goalWeek(state, goalId);
  const profile = goal.kind === "goal" ? goalProfile(state, goal) : [];
  const markers = goal.milestones
    .filter((milestone) => milestone.done)
    .map((milestone) => ({
      index: profile.findIndex((point) => point.weekStart === weekStartOf(milestone.date)),
      label: milestone.label,
    }))
    .filter((marker) => marker.index >= 0);
  const ahead = goal.milestones.filter((milestone) => !milestone.done);
  const passed = goal.milestones.filter((milestone) => milestone.done);

  return (
    <Screen title={goal.title} trailing={<CoachButton question={`How is ${goal.title} going?`} />}>
      <div className="px-4">
        <div className="flex flex-wrap gap-1.5">
          <MetaChip>{EFFORT_LABEL[goal.effort]}</MetaChip>
          <MetaChip>{cadenceLabel(goal)}</MetaChip>
          <MetaChip>{getGoalCategoryLabel(goal.category, goal.category)}</MetaChip>
        </div>
        {profile.length > 1 ? (
          <ScrubChart
            values={profile.map((point) => point.total)}
            labels={profile.map((point) => weekOfLabel(point.weekStart))}
            format={sessionsText}
            label={`${goal.title} profile`}
            markers={markers}
            color={categoryInk(goal.category)}
            height={170}
            className="mt-4"
          />
        ) : null}
      </div>

      {week.sessions.length > 0 ? (
        <Section title="This week">
          <ListGroup>
            {week.sessions.map((session) => (
              <SessionRow key={session.id} session={session} />
            ))}
          </ListGroup>
        </Section>
      ) : null}

      {ahead.length > 0 ? (
        <Section title="Waypoints ahead">
          <ListGroup>
            {ahead.map((milestone) => {
              const weeks = Math.max(1, Math.ceil(daysBetween(STUDY_TODAY, milestone.date) / 7));
              return (
                <ListRow
                  key={milestone.id}
                  leading={<Flag className="size-5 text-muted-foreground" aria-hidden />}
                  title={milestone.label}
                  subtitle={`${formatDate(milestone.date, "MMM d")} · in ${weeks} ${weeks === 1 ? "week" : "weeks"}`}
                  chevron={false}
                />
              );
            })}
          </ListGroup>
        </Section>
      ) : null}

      {passed.length > 0 ? (
        <Section title="Passed">
          <ListGroup>
            {passed.map((milestone) => (
              <ListRow
                key={milestone.id}
                leading={<Check className="size-5" style={{ color: categoryInk(goal.category) }} aria-hidden />}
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
