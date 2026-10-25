"use client";

import type { ReactNode } from "react";
import { Check } from "lucide-react";
import { ProfileButton, RerouteChips, SessionRow, UndoStaged } from "@/features/ux-mobile/kit/blocks";
import { categoryInk } from "@/features/ux-mobile/kit/color";
import { GoalGlyph, ListGroup, ListRow } from "@/features/ux-mobile/kit/primitives";
import { Screen } from "@/features/ux-mobile/kit/screen";
import { Sheet } from "@/features/ux-mobile/kit/sheet";
import { formatDate, isThisWeek } from "@/features/ux-mobile/format";
import type { SessionStatus, SessionView } from "@/features/ux-mobile/model";
import { STUDY_TODAY } from "@/features/ux-mobile/seed";

/**
 * A tab root that is a canvas: the title floats, content runs edge to edge,
 * and one persistent sheet rides over it. The wrapper isolates the sheet so
 * pushed screens still cover it.
 */
export function CanvasRoot({
  title,
  trailing = <ProfileButton />,
  sheet,
  children,
}: {
  title: string;
  trailing?: ReactNode;
  sheet: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="absolute inset-0 isolate">
      <Screen
        title={title}
        bare
        leading={
          <span className="mx-floating type-heading ml-1 inline-flex h-9 items-center rounded-full px-4 text-[17px]">
            {title}
          </span>
        }
        trailing={trailing}
      >
        <div className="pt-[calc(var(--mx-safe-top)+52px)]">{children}</div>
        <div aria-hidden className="h-[260px]" />
      </Screen>
      {sheet}
    </div>
  );
}

/** Peek says one thing, half shows the selection, full adds its context. */
export function CanvasSheet({ title, subtitle, children }: { title: string; subtitle?: ReactNode; children: ReactNode }) {
  return (
    <Sheet title={title} subtitle={subtitle} modal={false} aboveDock detents={["peek", "medium", "large"]} initialDetent="peek">
      {children}
    </Sheet>
  );
}

export interface DaySummary {
  sessions: SessionView[];
  done: number;
  missed: number;
  left: number;
  /** "3 left", "1 missed", "All done", "2 of 3 done", "2 planned" or "Nothing planned". */
  status: string;
}

/** Only this week's slips are recoverable; older misses read as a plain count. */
export function summarizeDay(date: string, sessions: SessionView[]): DaySummary {
  const counted = sessions.filter((session) => session.draft !== "let-go");
  const done = counted.filter((session) => session.done).length;
  const missed = counted.filter(
    (session) => session.live && session.status === "missed" && session.draft === null
  ).length;
  const left = counted.filter((session) => !session.done && session.status !== "missed").length;
  const status =
    counted.length === 0
      ? "Nothing planned"
      : missed > 0
        ? `${missed} missed`
        : date > STUDY_TODAY
          ? `${counted.length} planned`
          : left > 0
            ? `${left} left`
            : done === counted.length
              ? "All done"
              : `${done} of ${counted.length} done`;
  return { sessions: counted, done, missed, left, status };
}

/** "Thursday" this week, "Wed, Oct 28" otherwise. */
export function dayName(date: string) {
  return isThisWeek(date) ? formatDate(date, "EEEE") : formatDate(date, "EEE, MMM d");
}

const STATUS_TEXT: Record<SessionStatus, string> = {
  done: "Done",
  missed: "Missed",
  open: "Later today",
  upcoming: "Planned",
};

export function SheetSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="mt-6">
      <h3 className="type-heading pb-2 text-[17px]">{title}</h3>
      {children}
    </section>
  );
}

/**
 * A day's sessions. This week's can be completed and rerouted in place unless
 * the surface is a `record` of what happened; older days always are.
 */
export function DayRows({ sessions, record = false }: { sessions: SessionView[]; record?: boolean }) {
  if (sessions.length === 0) {
    return <p className="pt-1 text-[15px] text-muted-foreground">Nothing planned. A good day to rest.</p>;
  }
  const actionable = sessions.filter((session) => session.live && !record);
  const slipped = actionable.find((session) => session.status === "missed" && session.draft === null);
  const staged = actionable.filter((session) => session.draft === "move");
  return (
    <>
      <ListGroup className="mx-0 bg-muted/50">
        {sessions.map((session) =>
          session.live && !record ? (
            <SessionRow key={session.id} session={session} />
          ) : (
            <ListRow
              key={session.id}
              leading={<GoalGlyph goal={session.goal} size={36} />}
              title={session.goal.title}
              subtitle={STATUS_TEXT[session.status]}
              chevron={false}
              trailing={
                session.done ? (
                  <Check className="size-5" style={{ color: categoryInk(session.goal.category) }} aria-hidden />
                ) : null
              }
            />
          )
        )}
      </ListGroup>
      {slipped ? (
        <div className="mt-4">
          <p className="text-[14px]">Move {slipped.goal.title} to another day. Nothing changes until you save.</p>
          <RerouteChips session={slipped} className="-mx-5 mt-2 px-5" />
        </div>
      ) : null}
      {staged.map((session) => (
        <div key={session.id} className="mt-3 flex items-center justify-between gap-3 text-[14px]">
          <span className="text-muted-foreground">{session.goal.title} moved here · not saved</span>
          <UndoStaged session={session} />
        </div>
      ))}
    </>
  );
}
