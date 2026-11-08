"use client";

import { useState } from "react";
import { sessionTiming } from "@/features/ux-mobile/kit/blocks";
import { categoryInk } from "@/features/ux-mobile/kit/color";
import { useMobileNav } from "@/features/ux-mobile/kit/nav-context";
import {
  GoalGlyph,
  HoldComplete,
  ListGroup,
  ListRow,
  ProgressBar,
  Section,
  SecondaryButton,
} from "@/features/ux-mobile/kit/primitives";
import { Screen } from "@/features/ux-mobile/kit/screen";
import { cadenceLabel, goalWeek, nextSession, percentOf, weekSessions } from "@/features/ux-mobile/model";
import { useStudy } from "@/features/ux-mobile/study-state";

/** The next session, docked above the tab bar on every tab. */
export function NowBar() {
  const { state } = useStudy();
  const nav = useMobileNav();
  const next = nextSession(state);
  if (!next) return null;
  const week = goalWeek(state, next.goal.id);
  return (
    <div role="region" aria-label="Now bar" className="mx-floating relative overflow-hidden">
      <div className="flex h-14 items-center gap-3 pl-2 pr-1.5">
        <GoalGlyph goal={next.goal} size={40} />
        <button
          type="button"
          aria-label={`Open ${next.goal.title}`}
          onClick={() => nav.present("now", { id: next.id })}
          className="min-w-0 flex-1 text-left after:absolute after:inset-0 after:content-['']"
        >
          <span className="block truncate text-[15px] font-semibold">{next.goal.title}</span>
          <span className="block truncate text-[13px] text-muted-foreground">{sessionTiming(next)}</span>
        </button>
        <HoldComplete session={next} className="relative z-10" />
      </div>
      <span aria-hidden className="absolute inset-x-3 bottom-0 h-0.5 overflow-hidden rounded-full bg-muted">
        <span
          className="block h-full rounded-full"
          style={{ width: `${percentOf(week.done, week.planned)}%`, backgroundColor: categoryInk(next.goal.category) }}
        />
      </span>
    </div>
  );
}

/** The Now bar expanded: art, this week's progress, the hold control and the queue behind it. */
export function NowView({ initialId }: { initialId: string }) {
  const { state } = useStudy();
  const nav = useMobileNav();
  const [id, setId] = useState(initialId);
  const planned = weekSessions(state).filter((session) => session.draft !== "let-go");
  const session = planned.find((item) => item.id === id) ?? planned[0];
  const queue = planned
    .slice(planned.indexOf(session) + 1)
    .filter((item) => !item.done && item.status !== "missed")
    .slice(0, 4);
  const week = goalWeek(state, session.goal.id);

  return (
    <Screen title="Now">
      <div className="flex flex-col items-center px-6 pt-2">
        <GoalGlyph goal={session.goal} size={232} className="rounded-[28px] shadow-lg" />
        <div className="mt-6 w-full">
          <div className="type-heading truncate text-[26px] leading-tight">{session.goal.title}</div>
          <div className="text-[15px] text-muted-foreground">
            {sessionTiming(session)} · {cadenceLabel(session.goal)}
          </div>
          <ProgressBar
            value={week.done}
            target={week.planned}
            color={categoryInk(session.goal.category)}
            label={`${session.goal.title} this week`}
            className="mt-4"
          />
          <div className="mt-1.5 flex justify-between text-[12px] tabular-nums text-muted-foreground">
            <span>
              {week.done} of {week.planned}
            </span>
            <span>this week</span>
          </div>
        </div>
        <div className="mt-5 flex flex-col items-center gap-2">
          {session.status === "missed" ? null : <HoldComplete session={session} size="lg" />}
          {session.done && queue[0] ? (
            <SecondaryButton onClick={() => setId(queue[0].id)}>Next: {queue[0].goal.title}</SecondaryButton>
          ) : (
            <span className="text-[13px] text-muted-foreground">{session.done ? "Done" : "Hold to complete"}</span>
          )}
        </div>
      </div>

      <Section title="Coach tip">
        <div className="mx-4 rounded-[22px] bg-card p-4">
          <p className="text-[15px] leading-relaxed">{session.goal.note}</p>
          <SecondaryButton
            className="mt-3"
            onClick={() => nav.openSheet("coach", { q: `Any tips for ${session.goal.title}?` })}
          >
            Ask coach
          </SecondaryButton>
        </div>
      </Section>

      {queue.length > 0 ? (
        <Section title="Up next">
          <ListGroup>
            {queue.map((item) => (
              <ListRow
                key={item.id}
                leading={<GoalGlyph goal={item.goal} size={36} />}
                title={item.goal.title}
                subtitle={sessionTiming(item)}
                onPress={() => setId(item.id)}
              />
            ))}
          </ListGroup>
        </Section>
      ) : null}
    </Screen>
  );
}
