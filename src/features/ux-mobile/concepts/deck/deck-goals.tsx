"use client";

import { useState } from "react";
import { Check, Flag, RotateCcw } from "lucide-react";
import { getGoalCategoryLabel } from "@/lib/goals/category";
import { cn } from "@/lib/utils";
import { CoachButton, GoalPlanList, ProfileButton, SessionRow } from "@/features/ux-mobile/kit/blocks";
import { Pips } from "@/features/ux-mobile/kit/charts";
import { categoryInk, categoryTile } from "@/features/ux-mobile/kit/color";
import { useMobileNav } from "@/features/ux-mobile/kit/nav-context";
import { goalIcon, IconButton, ListGroup, ListRow, PrimaryButton, Section } from "@/features/ux-mobile/kit/primitives";
import { Screen } from "@/features/ux-mobile/kit/screen";
import { formatDate, placementLabel } from "@/features/ux-mobile/format";
import { cadenceLabel, goalById, goalLifetime, goalNext, goalStreakWeeks, goalWeek } from "@/features/ux-mobile/model";
import { STUDY_GOALS, type StudyGoal } from "@/features/ux-mobile/seed";
import { useStudy } from "@/features/ux-mobile/study-state";

const FACE = "absolute inset-0 overflow-hidden rounded-[28px] [backface-visibility:hidden]";

/** A full-bleed goal cover; tap it and it turns over to the facts. */
function GoalCover({ goal, position, onOpen }: { goal: StudyGoal; position?: string; onOpen?: () => void }) {
  const { state } = useStudy();
  const [flipped, setFlipped] = useState(false);
  const week = goalWeek(state, goal.id);
  const next = goalNext(state, goal.id);
  const Icon = goalIcon(goal);
  const facts: [string, string][] = [
    ["Next", next ? placementLabel(next) : week.planned > 0 ? "Done for the week" : "Not this week"],
    ["This week", week.planned > 0 ? `${week.done} of ${week.planned}` : "Nothing planned"],
    ["All time", `${goalLifetime(state, goal.id)} sessions`],
    ["Until", goal.until ? formatDate(goal.until, "MMM d, yyyy") : "No end date"],
  ];
  if (goal.cadence?.per === "week") facts.splice(2, 0, ["Weeks on cadence", String(goalStreakWeeks(state, goal))]);

  return (
    <article aria-label={goal.title} className="mx-pager-page relative h-[540px] [perspective:1600px]">
      <div
        className="relative h-full transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] [transform-style:preserve-3d] motion-reduce:transition-none"
        style={{ transform: flipped ? "rotateY(180deg)" : "none" }}
      >
        <div inert={flipped} className={FACE} style={categoryTile(goal.category)}>
          <button
            type="button"
            aria-label={`Turn over ${goal.title}`}
            onClick={() => setFlipped(true)}
            className="absolute inset-0"
          />
          <div className="pointer-events-none relative flex h-full flex-col p-6">
            <div className="flex justify-between text-[13px] font-semibold opacity-75">
              <span>{getGoalCategoryLabel(goal.category, goal.category)}</span>
              {position ? <span>{position}</span> : null}
            </div>
            <Icon className="mt-auto size-24" strokeWidth={1.4} aria-hidden />
            <h3 className="type-title mt-6 text-[46px] leading-[1.02]">{goal.title}</h3>
            <p className="mt-2 text-[17px] opacity-80">{cadenceLabel(goal)}</p>
            {week.planned > 0 ? <Pips done={week.done} total={week.planned} size={10} color="currentColor" className="mt-4" /> : null}
            <p className="mt-6 text-[13px] font-medium opacity-70">Tap to turn over</p>
          </div>
        </div>

        <div inert={!flipped} className={cn(FACE, "flex flex-col bg-card p-6 [transform:rotateY(180deg)]")}>
          <div className="flex items-center gap-3">
            <span className="type-heading min-w-0 flex-1 truncate text-[22px]">{goal.title}</span>
            <IconButton label="Turn back" variant="tinted" className="size-10" onClick={() => setFlipped(false)}>
              <RotateCcw className="size-[18px]" />
            </IconButton>
          </div>
          <dl className="mt-4 divide-y divide-border">
            {facts.map(([label, value]) => (
              <div key={label} className="flex items-baseline justify-between gap-3 py-2.5">
                <dt className="text-[15px] text-muted-foreground">{label}</dt>
                <dd className="truncate text-[15px] font-semibold">{value}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-3 line-clamp-3 text-[14px] text-muted-foreground">{goal.note}</p>
          {onOpen ? (
            <PrimaryButton className="mt-auto" onClick={onOpen}>
              Open goal
            </PrimaryButton>
          ) : null}
        </div>
      </div>
    </article>
  );
}

/** Goals as a vertical pager of covers, one per screen. */
export function DeckGoals() {
  const nav = useMobileNav();
  return (
    <Screen title="Goals" trailing={<ProfileButton />} className="mx-pager">
      <div className="space-y-4 px-4 pt-2">
        {STUDY_GOALS.map((goal, index) => (
          <GoalCover
            key={goal.id}
            goal={goal}
            position={`${index + 1} of ${STUDY_GOALS.length}`}
            onOpen={() => nav.push("goal", { id: goal.id })}
          />
        ))}
      </div>
    </Screen>
  );
}

export function DeckGoalScreen({ goalId }: { goalId: string }) {
  const { state } = useStudy();
  const goal = goalById(goalId);
  const week = goalWeek(state, goal.id);
  const ink = categoryInk(goal.category);
  return (
    <Screen title={goal.title} trailing={<CoachButton question={`How is ${goal.title} going?`} />}>
      <div className="px-4 pt-2">
        <GoalCover goal={goal} />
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
