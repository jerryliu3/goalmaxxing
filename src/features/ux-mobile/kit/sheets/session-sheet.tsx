"use client";

import { CalendarClock } from "lucide-react";
import { useMobileNav } from "@/features/ux-mobile/kit/nav-context";
import { Chip, GoalGlyph, HoldComplete, ListGroup, ListRow } from "@/features/ux-mobile/kit/primitives";
import { Sheet } from "@/features/ux-mobile/kit/sheet";
import { dayLabel, dayPhrase, placementLabel, shiftDate } from "@/features/ux-mobile/format";
import { weekSessions } from "@/features/ux-mobile/model";
import { STUDY_TODAY } from "@/features/ux-mobile/seed";
import { useStudy } from "@/features/ux-mobile/study-state";

export function SessionSheet({ id }: { id?: string }) {
  const { state, dispatch } = useStudy();
  const nav = useMobileNav();
  const session = weekSessions(state).find((item) => item.id === id);
  if (!session) return null;
  const tomorrow = { date: shiftDate(session.date < STUDY_TODAY ? STUDY_TODAY : session.date, 1), time: session.time };
  const canMove = !session.done && session.date <= shiftDate(STUDY_TODAY, 2);
  return (
    <Sheet title={session.goal.title} subtitle={placementLabel(session)} detents={["medium", "large"]} initialDetent="medium">
      <div className="flex items-center gap-4 pt-1">
        <HoldComplete session={session} size="lg" />
        <div className="text-[15px] leading-snug">
          {session.done ? "Done. Hold to undo." : "Hold the circle to complete."}
          <div className="text-[13px] text-muted-foreground">{session.goal.note}</div>
        </div>
      </div>
      {canMove ? (
        <div className="mt-5 flex flex-wrap gap-2">
          <Chip
            onClick={() => {
              dispatch({ type: "stage-move", id: session.id, placement: tomorrow });
              nav.toast(`Move to ${dayPhrase(tomorrow.date)} staged`, () => dispatch({ type: "unstage", id: session.id }));
            }}
          >
            <CalendarClock className="size-4" aria-hidden /> {dayLabel(tomorrow.date)}, same time
          </Chip>
        </div>
      ) : null}
      <ListGroup className="mx-0 mt-5 bg-muted/50">
        <ListRow
          leading={<GoalGlyph goal={session.goal} size={34} />}
          title="Open goal"
          onPress={() => {
            nav.closeSheet();
            nav.push("goal", { id: session.goal.id });
          }}
        />
      </ListGroup>
    </Sheet>
  );
}
