"use client";

import { useState } from "react";
import { ChevronDown, ChevronUp, Clock } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { cn } from "@/lib/utils";
import { ProfileButton, ReviewRow } from "@/features/ux-mobile/kit/blocks";
import { categoryInk } from "@/features/ux-mobile/kit/color";
import { MonthGrid } from "@/features/ux-mobile/kit/month-grid";
import { useMobileNav } from "@/features/ux-mobile/kit/nav-context";
import { GoalGlyph, ListGroup, ListRow, Section } from "@/features/ux-mobile/kit/primitives";
import { Screen } from "@/features/ux-mobile/kit/screen";
import { formatDate, formatTime, shiftDate, weekStartOf } from "@/features/ux-mobile/format";
import { daySessions, slippedSessions, summarizeDay, WEEKDAY_LETTER, type SessionView } from "@/features/ux-mobile/model";
import { STUDY_NOW, STUDY_TODAY } from "@/features/ux-mobile/seed";
import { useStudy } from "@/features/ux-mobile/study-state";
import {
  railSessions,
  sessionBlock,
  TimeRail,
  type RailBlock,
} from "@/features/ux-mobile/concepts/timeline/timeline-rail";

const SWIPE_PX = 36;
const DAY_SLOTS = [
  { label: "Morning", time: "09:00" },
  { label: "Afternoon", time: "14:00" },
  { label: "Evening", time: "19:00" },
];

function WeekStrip({ selected, onSelect }: { selected: string; onSelect: (date: string) => void }) {
  const { state } = useStudy();
  const start = weekStartOf(selected);
  return (
    <div role="group" aria-label="Week" className="grid grid-cols-7 gap-1 px-3">
      {WEEKDAY_LETTER.map((letter, index) => {
        const date = shiftDate(start, index);
        const picked = date === selected;
        const sessions = daySessions(state, date).filter((session) => session.draft !== "let-go");
        return (
          <button
            key={date}
            type="button"
            aria-label={formatDate(date, "EEEE, MMM d")}
            aria-pressed={picked}
            onClick={() => onSelect(date)}
            className="mx-press flex flex-col items-center gap-1 py-1"
          >
            <span className="text-[11px] font-medium text-muted-foreground">{letter}</span>
            <span
              className={cn(
                "grid size-9 place-items-center rounded-full text-[17px] tabular-nums",
                picked
                  ? "bg-day-selected font-semibold text-day-selected-foreground"
                  : date === STUDY_TODAY && "font-semibold text-today"
              )}
            >
              {Number(date.slice(8))}
            </span>
            <span className="flex h-1.5 gap-[3px]" aria-hidden>
              {sessions.slice(0, 3).map((session) => (
                <span
                  key={session.id}
                  className="size-1.5 rounded-full"
                  style={
                    session.done
                      ? { backgroundColor: categoryInk(session.goal.category) }
                      : { boxShadow: `inset 0 0 0 1.5px ${categoryInk(session.goal.category)}` }
                  }
                />
              ))}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/**
 * Pull the strip down for the month and push it up for the week; swipe it
 * sideways for the next or previous week. The chevron opens the month too.
 */
function Calendar({ selected, onSelect }: { selected: string; onSelect: (date: string) => void }) {
  const reduced = Boolean(useReducedMotion());
  const [month, setMonth] = useState(false);
  return (
    <div>
      <motion.div
        drag={!reduced}
        dragDirectionLock
        dragConstraints={{ top: 0, bottom: 0, left: 0, right: 0 }}
        dragElastic={0.3}
        onDragEnd={(_, { offset }) => {
          if (Math.abs(offset.x) > Math.abs(offset.y)) {
            if (!month && Math.abs(offset.x) > SWIPE_PX) onSelect(shiftDate(selected, offset.x < 0 ? 7 : -7));
          } else if (offset.y > SWIPE_PX) {
            setMonth(true);
          } else if (offset.y < -SWIPE_PX) {
            setMonth(false);
          }
        }}
      >
        {month ? (
          <MonthGrid
            monthStart={`${selected.slice(0, 7)}-01`}
            selected={selected}
            onSelect={(date) => {
              onSelect(date);
              setMonth(false);
            }}
          />
        ) : (
          <WeekStrip selected={selected} onSelect={onSelect} />
        )}
      </motion.div>
      <button
        type="button"
        aria-expanded={month}
        onClick={() => setMonth(!month)}
        className="mx-press mx-auto mt-1 flex h-7 items-center gap-1 px-3 text-[13px] text-muted-foreground"
      >
        {month ? <ChevronUp className="size-4" aria-hidden /> : <ChevronDown className="size-4" aria-hidden />}
        {month ? "Show week" : "Show month"}
      </button>
    </div>
  );
}

/** Sessions without a place on the rail: this week's slips, and the day's anytime sessions. */
function NeedsATime({ date }: { date: string }) {
  const { state, dispatch } = useStudy();
  const nav = useMobileNav();
  const anytime = daySessions(state, date).filter(
    (session) => session.live && session.time === null && !session.done && session.draft === null
  );
  if (slippedSessions(state).length === 0 && anytime.length === 0) return null;

  const pickTime = (session: SessionView) =>
    nav.showMenu({
      title: session.goal.title,
      items: DAY_SLOTS.map((slot) => ({
        label: `${slot.label} · ${formatTime(slot.time)}`,
        icon: Clock,
        onSelect: () => dispatch({ type: "stage-move", id: session.id, placement: { date: session.date, time: slot.time } }),
      })),
    });

  return (
    <Section title="Needs a time" className="mt-4">
      <ListGroup>
        <ReviewRow />
        {anytime.map((session) => (
          <ListRow
            key={session.id}
            leading={<GoalGlyph goal={session.goal} size={34} />}
            title={session.goal.title}
            subtitle="Anytime"
            chevron={false}
            trailing={
              <button
                type="button"
                aria-label={`Pick a time for ${session.goal.title}`}
                onClick={() => pickTime(session)}
                className="mx-press h-9 rounded-full bg-muted px-3.5 text-[14px] font-semibold"
              >
                Pick a time
              </button>
            }
          />
        ))}
      </ListGroup>
    </Section>
  );
}

/** The day as a time rail under a week strip; move a block and the change waits for Save. */
export function TimelineAgenda() {
  const { state, dispatch } = useStudy();
  const nav = useMobileNav();
  const [selected, setSelected] = useState(STUDY_TODAY);
  const day = summarizeDay(selected, daySessions(state, selected));

  const blocks: RailBlock[] = railSessions(day.sessions).map((session) => ({
    ...sessionBlock(session),
    onPress: session.live ? () => nav.openSheet("session", { id: session.id }) : undefined,
    onMove:
      session.live && !session.done
        ? (time: string) => dispatch({ type: "stage-move", id: session.id, placement: { date: session.date, time } })
        : undefined,
  }));

  return (
    <Screen
      title={formatDate(selected, "EEEE")}
      large
      trailing={
        <>
          {selected !== STUDY_TODAY ? (
            <button
              type="button"
              onClick={() => setSelected(STUDY_TODAY)}
              className="mx-press h-9 rounded-full px-3 text-[15px] font-semibold"
            >
              Today
            </button>
          ) : null}
          <ProfileButton />
        </>
      }
    >
      <p className="px-4 pb-3 text-[15px] text-muted-foreground">
        {formatDate(selected, "MMMM d")} · {day.status}
      </p>
      <Calendar selected={selected} onSelect={setSelected} />
      <NeedsATime date={selected} />
      <div className="mt-5">
        <TimeRail columns={[{ key: selected, blocks }]} now={selected === STUDY_TODAY ? STUDY_NOW : null} />
      </div>
      <p className="px-4 pt-3 text-center text-[13px] text-muted-foreground">
        Drag a block by its grip or use the arrow keys. Moves snap to 15 minutes and wait for Save.
      </p>
    </Screen>
  );
}
