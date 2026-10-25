"use client";

import { cn } from "@/lib/utils";
import { categoryInk } from "@/features/ux-mobile/kit/color";
import { formatDate, monthDays, monthEnd } from "@/features/ux-mobile/format";
import { daySessions, summarizeDay, WEEKDAY_LETTER, type SessionView } from "@/features/ux-mobile/model";
import { STUDY_TODAY } from "@/features/ux-mobile/seed";
import { useStudy } from "@/features/ux-mobile/study-state";

/** A month of day cells with a dot per session: filled when done, hollow when planned. */
export function MonthGrid({
  monthStart,
  selected,
  onSelect,
}: {
  monthStart: string;
  selected: string;
  onSelect: (date: string) => void;
}) {
  const { state } = useStudy();
  const end = monthEnd(monthStart);
  return (
    <div className="px-3" role="group" aria-label={formatDate(monthStart, "MMMM yyyy")}>
      <div className="grid grid-cols-7 gap-1 pb-1.5" aria-hidden>
        {WEEKDAY_LETTER.map((letter, index) => (
          <span key={index} className="text-center text-[12px] font-medium text-muted-foreground">
            {letter}
          </span>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-1">
        {monthDays(monthStart).map((date) => (
          <DayCell
            key={date}
            date={date}
            sessions={daySessions(state, date)}
            outside={date < monthStart || date > end}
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
  outside,
  selected,
  onSelect,
}: {
  date: string;
  sessions: SessionView[];
  outside: boolean;
  selected: boolean;
  onSelect: (date: string) => void;
}) {
  const day = summarizeDay(date, sessions);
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
