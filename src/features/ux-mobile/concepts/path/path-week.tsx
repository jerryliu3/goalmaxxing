"use client";

import { Trophy } from "lucide-react";
import { Pips } from "@/features/ux-mobile/kit/charts";
import { categoryInk } from "@/features/ux-mobile/kit/color";
import { useMobileNav } from "@/features/ux-mobile/kit/nav-context";
import { GoalGlyph, ListGroup, ListRow, Section } from "@/features/ux-mobile/kit/primitives";
import { Screen } from "@/features/ux-mobile/kit/screen";
import { goalWeek, weeklyXp, weekProgress } from "@/features/ux-mobile/model";
import { STUDY_GOALS } from "@/features/ux-mobile/seed";
import { useStudy } from "@/features/ux-mobile/study-state";

/** Where the trophy node leads: the week so far, goal by goal. */
export function PathWeekRecap() {
  const { state } = useStudy();
  const nav = useMobileNav();
  const week = weekProgress(state);
  const xp = weeklyXp(state, 1)[0].xp;
  const goals = STUDY_GOALS.map((goal) => ({ goal, week: goalWeek(state, goal.id) })).filter(
    (item) => item.week.planned > 0
  );

  return (
    <Screen title="This week">
      <div className="px-4 pt-2 text-center">
        <span className="mx-auto grid size-20 place-items-center rounded-full bg-muted">
          <Trophy className="size-10" aria-hidden />
        </span>
        <h2 className="type-title mt-3 text-[32px] leading-tight tabular-nums">
          {week.done} of {week.planned}
        </h2>
        <p className="text-[15px] text-muted-foreground">
          {week.done === week.planned
            ? `Trophy earned · ${xp} XP`
            : `${week.planned - week.done} more for the week trophy · ${xp} XP so far`}
        </p>
      </div>

      <Section title="Goal by goal">
        <ListGroup>
          {goals.map(({ goal, week: progress }) => (
            <ListRow
              key={goal.id}
              leading={<GoalGlyph goal={goal} size={36} />}
              title={goal.title}
              subtitle={`${progress.done} of ${progress.planned}`}
              onPress={() => nav.push("goal", { id: goal.id })}
              trailing={<Pips done={progress.done} total={progress.planned} color={categoryInk(goal.category)} />}
            />
          ))}
        </ListGroup>
      </Section>
    </Screen>
  );
}
