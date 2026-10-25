"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import {
  CanvasRoot,
  CanvasSheet,
  DayRows,
  dayName,
  SheetSection,
  summarizeDay,
} from "@/features/ux-mobile/concepts/terrain/terrain-shell";
import { ProfileButton } from "@/features/ux-mobile/kit/blocks";
import { Pips } from "@/features/ux-mobile/kit/charts";
import { categoryInk } from "@/features/ux-mobile/kit/color";
import { ListGroup, ListRow } from "@/features/ux-mobile/kit/primitives";
import { formatDate, shiftDate, WEEK_DATES, weekStartOf } from "@/features/ux-mobile/format";
import { daySessions, WEEKDAY_LETTER, type SessionView } from "@/features/ux-mobile/model";
import { STUDY_TODAY } from "@/features/ux-mobile/seed";
import { useStudy } from "@/features/ux-mobile/study-state";

const MONTH_START = "2026-10-01";
const MONTH_END = "2026-10-31";

/** Monday-first days covering the month, padded to whole weeks. */
const MONTH_DAYS = (() => {
  const days: string[] = [];
  for (let date = weekStartOf(MONTH_START); date <= MONTH_END || days.length % 7 !== 0; date = shiftDate(date, 1)) {
    days.push(date);
  }
  return days;
})();

export function TerrainAgenda() {
  const { state } = useStudy();
  const [date, setDate] = useState(STUDY_TODAY);
  const day = summarizeDay(date, daySessions(state, date));
  const subtitle =
    date > STUDY_TODAY
      ? formatDate(date, "MMMM d")
      : `${formatDate(date, "MMMM d")} · ${day.done} of ${day.sessions.length} done`;

  return (
    <CanvasRoot
      title={formatDate(MONTH_START, "MMMM")}
      trailing={
        <>
          {date !== STUDY_TODAY ? (
            <button
              type="button"
              onClick={() => setDate(STUDY_TODAY)}
              className="mx-floating mx-press h-9 rounded-full px-3.5 text-[14px] font-semibold"
            >
              Today
            </button>
          ) : null}
          <ProfileButton />
        </>
      }
      sheet={
        <CanvasSheet title={`${dayName(date)} · ${day.status}`} subtitle={subtitle}>
          <DayRows sessions={day.sessions} />
          <SheetSection title="This week">
            <ListGroup className="mx-0 bg-muted/50">
              {WEEK_DATES.map((weekDate) => {
                const summary = summarizeDay(weekDate, daySessions(state, weekDate));
                return (
                  <ListRow
                    key={weekDate}
                    title={formatDate(weekDate, "EEEE")}
                    subtitle={summary.status}
                    onPress={() => setDate(weekDate)}
                    trailing={<Pips done={summary.done} total={summary.sessions.length} />}
                  />
                );
              })}
            </ListGroup>
          </SheetSection>
        </CanvasSheet>
      }
    >
      <MonthCanvas selected={date} onSelect={setDate} />
    </CanvasRoot>
  );
}

function MonthCanvas({ selected, onSelect }: { selected: string; onSelect: (date: string) => void }) {
  const { state } = useStudy();
  return (
    <div className="px-3" role="group" aria-label={formatDate(MONTH_START, "MMMM yyyy")}>
      <div className="grid grid-cols-7 gap-1 pb-1.5" aria-hidden>
        {WEEKDAY_LETTER.map((letter, index) => (
          <span key={index} className="text-center text-[12px] font-medium text-muted-foreground">
            {letter}
          </span>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-1">
        {MONTH_DAYS.map((date) => (
          <DayCell
            key={date}
            date={date}
            sessions={daySessions(state, date)}
            selected={date === selected}
            onSelect={onSelect}
          />
        ))}
      </div>
      <div className="mt-3 flex justify-center gap-4 text-[12px] text-muted-foreground" aria-hidden>
        <span className="flex items-center gap-1.5">
          <span className="size-1.5 rounded-full bg-foreground" /> Done
        </span>
        <span className="flex items-center gap-1.5">
          <span className="size-1.5 rounded-full shadow-[inset_0_0_0_1.5px_var(--foreground)]" /> Planned
        </span>
        <span className="flex items-center gap-1.5">
          <span className="size-1.5 rounded-full bg-recover" /> Needs a move
        </span>
      </div>
    </div>
  );
}

function DayCell({
  date,
  sessions,
  selected,
  onSelect,
}: {
  date: string;
  sessions: SessionView[];
  selected: boolean;
  onSelect: (date: string) => void;
}) {
  const day = summarizeDay(date, sessions);
  const outside = date < MONTH_START || date > MONTH_END;
  return (
    <button
      type="button"
      aria-label={`${formatDate(date, "EEEE, MMM d")}: ${day.status.toLowerCase()}`}
      aria-pressed={selected}
      onClick={() => onSelect(date)}
      className={cn(
        "mx-press flex h-[62px] flex-col items-center gap-1 rounded-[14px] pt-1.5",
        selected
          ? "bg-day-selected text-day-selected-foreground"
          : day.missed > 0
            ? "bg-recover/15 ring-1 ring-inset ring-recover"
            : "bg-card",
        outside && !selected && "opacity-45"
      )}
    >
      <span
        className={cn(
          "grid size-7 place-items-center rounded-full text-[14px] tabular-nums",
          date === STUDY_TODAY && "bg-today font-semibold text-today-foreground"
        )}
      >
        {Number(date.slice(8))}
      </span>
      <span className="flex max-w-full flex-wrap justify-center gap-[3px] px-1" aria-hidden>
        {day.sessions.slice(0, 4).map((session) => (
          <SessionDot key={session.id} session={session} />
        ))}
      </span>
    </button>
  );
}

function SessionDot({ session }: { session: SessionView }) {
  if (session.live && session.status === "missed" && session.draft === null) {
    return <span className="size-1.5 rounded-full bg-recover" />;
  }
  const ink = categoryInk(session.goal.category);
  return (
    <span
      className="size-1.5 rounded-full"
      style={session.done ? { backgroundColor: ink } : { boxShadow: `inset 0 0 0 1.5px ${ink}` }}
    />
  );
}
