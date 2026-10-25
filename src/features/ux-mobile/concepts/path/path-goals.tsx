"use client";

import { BookOpen, Check, Lightbulb } from "lucide-react";
import { getCategoryLabel } from "@/lib/goals/category";
import { cn } from "@/lib/utils";
import { GoalPlanList, ProfileButton, SessionRow } from "@/features/ux-mobile/kit/blocks";
import { Pips } from "@/features/ux-mobile/kit/charts";
import { categoryInk, categoryVars } from "@/features/ux-mobile/kit/color";
import { useMobileNav } from "@/features/ux-mobile/kit/nav-context";
import { GoalGlyph, ListGroup, Section, SecondaryButton } from "@/features/ux-mobile/kit/primitives";
import { Screen } from "@/features/ux-mobile/kit/screen";
import { formatDate } from "@/features/ux-mobile/format";
import { cadenceLabel, goalById, goalLifetime, goalNext, goalWeek } from "@/features/ux-mobile/model";
import { STUDY_GOALS } from "@/features/ux-mobile/seed";
import { useStudy } from "@/features/ux-mobile/study-state";

/** Each goal is a unit: its band, its cadence, this week's dots, and a guidebook. */
export function PathGoals() {
  const { state } = useStudy();
  const nav = useMobileNav();
  return (
    <Screen title="Goals" large trailing={<ProfileButton />}>
      <div className="mt-2 space-y-4 px-4">
        {STUDY_GOALS.map((goal, index) => {
          const week = goalWeek(state, goal.id);
          return (
            <article
              key={goal.id}
              aria-label={goal.title}
              className="overflow-hidden rounded-[24px] bg-card"
              style={categoryVars(goal.category)}
            >
              <div className="mx-wash-strong flex items-center gap-3 px-4 py-3.5">
                <div className="min-w-0 flex-1">
                  <div
                    className="text-[12px] font-semibold uppercase tracking-[0.08em]"
                    style={{ color: categoryInk(goal.category) }}
                  >
                    Unit {index + 1} · {getCategoryLabel(goal.category)}
                  </div>
                  <h3 className="type-heading mt-0.5 truncate text-[20px] leading-tight">{goal.title}</h3>
                  <div className="text-[13px] text-muted-foreground">{cadenceLabel(goal)}</div>
                </div>
                <button
                  type="button"
                  onClick={() => nav.push("goal", { id: goal.id })}
                  aria-label={`${goal.title} guidebook`}
                  className="mx-press flex h-11 shrink-0 items-center gap-1.5 rounded-2xl bg-card px-3 text-[14px] font-semibold"
                >
                  <BookOpen className="size-4" aria-hidden />
                  Guidebook
                </button>
              </div>
              <div className="flex min-h-11 items-center gap-3 px-4 py-2.5">
                {week.planned > 0 ? (
                  <Pips done={week.done} total={week.planned} size={10} color={categoryInk(goal.category)} />
                ) : null}
                <span className="text-[13px] text-muted-foreground">
                  {week.planned > 0 ? `${week.done} of ${week.planned} this week` : "Nothing planned this week"}
                </span>
              </div>
            </article>
          );
        })}
      </div>
    </Screen>
  );
}

/** The guidebook: milestones on a rope, a tip, and the plan. */
export function PathGuidebook({ goalId }: { goalId: string }) {
  const { state } = useStudy();
  const nav = useMobileNav();
  const goal = goalById(goalId);
  const next = goalNext(state, goal.id);
  const firstOpen = goal.milestones.findIndex((milestone) => !milestone.done);

  return (
    <Screen title={goal.title}>
      <header className="flex items-center gap-3 px-4 pt-2" style={categoryVars(goal.category)}>
        <GoalGlyph goal={goal} size={56} />
        <div className="min-w-0">
          <h2 className="type-title truncate text-[28px] leading-tight">{goal.title}</h2>
          <p className="text-[14px] text-muted-foreground">
            {cadenceLabel(goal)} · {goalLifetime(state, goal.id)} sessions so far
          </p>
        </div>
      </header>

      {next ? (
        <Section title="Up next">
          <ListGroup>
            <SessionRow session={next} />
          </ListGroup>
        </Section>
      ) : null}

      {goal.milestones.length > 0 ? (
        <Section title="Milestones">
          <ol className="relative mx-4 space-y-5 pl-12">
            <span aria-hidden className="absolute bottom-3 left-[19px] top-3 w-1 rounded-full bg-muted" />
            {goal.milestones.map((milestone, index) => (
              <li key={milestone.id} className="relative flex min-h-10 flex-col justify-center">
                <span
                  aria-hidden
                  className={cn(
                    "absolute -left-12 top-1/2 grid size-10 -translate-y-1/2 place-items-center rounded-full",
                    milestone.done ? "text-primary-foreground" : "bg-card",
                    !milestone.done && index !== firstOpen && "ring-2 ring-border"
                  )}
                  style={
                    milestone.done
                      ? { backgroundColor: categoryInk(goal.category) }
                      : index === firstOpen
                        ? { boxShadow: `0 0 0 3px ${categoryInk(goal.category)}` }
                        : undefined
                  }
                >
                  {milestone.done ? <Check className="size-5" strokeWidth={3} /> : null}
                </span>
                <span className="type-item text-[16px]">{milestone.label}</span>
                <span className="text-[13px] text-muted-foreground">
                  {milestone.done ? "Reached" : index === firstOpen ? "Next" : "Later"} ·{" "}
                  {formatDate(milestone.date, "MMM d")}
                </span>
              </li>
            ))}
          </ol>
        </Section>
      ) : null}

      <Section title="Tip">
        <div className="mx-4 rounded-[22px] bg-card p-4">
          <div className="flex gap-3">
            <Lightbulb className="mt-0.5 size-5 shrink-0 text-today" aria-hidden />
            <p className="text-[15px] leading-snug">{goal.note}</p>
          </div>
          <SecondaryButton
            className="mt-3 w-full"
            onClick={() => nav.openSheet("coach", { q: `How do I keep ${goal.title} on track?` })}
          >
            Ask coach about {goal.title}
          </SecondaryButton>
        </div>
      </Section>

      <Section title="The plan">
        <GoalPlanList goal={goal} />
      </Section>
    </Screen>
  );
}
