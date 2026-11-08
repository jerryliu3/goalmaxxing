"use client";

import { useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { cn } from "@/lib/utils";
import { RecordGrid } from "@/features/ux-mobile/kit/achievements";
import { ProfileButton } from "@/features/ux-mobile/kit/blocks";
import { GoalGlyph, IconButton, ListGroup, ListRow, Section } from "@/features/ux-mobile/kit/primitives";
import { Screen } from "@/features/ux-mobile/kit/screen";
import { formatDate, formatTime, monthDays, monthEnd, shiftDate } from "@/features/ux-mobile/format";
import {
  activeMonths,
  dailyCounts,
  daySessions,
  FIRST_ACTIVE_DATE,
  monthSummary,
  STATUS_LABEL,
  WEEKDAY_LETTER,
} from "@/features/ux-mobile/model";
import { STUDY_TODAY } from "@/features/ux-mobile/seed";
import { useStudy } from "@/features/ux-mobile/study-state";

type Zoom = "year" | "month" | "day";

const ZOOMS = [
  { value: "year", label: "Year" },
  { value: "month", label: "Month" },
  { value: "day", label: "Day" },
] as const;
const THIS_MONTH = `${STUDY_TODAY.slice(0, 7)}-01`;
const YEAR_MONTHS = Array.from({ length: 12 }, (_, index) => `${STUDY_TODAY.slice(0, 4)}-${String(index + 1).padStart(2, "0")}-01`);
const MONTHS = activeMonths();

function monthOf(date: string) {
  return `${date.slice(0, 7)}-01`;
}

function heat(count: number) {
  return `var(--gm-heatmap-${Math.min(4, count)})`;
}

function sessionsText(count: number) {
  return `${count} ${count === 1 ? "session" : "sessions"}`;
}

function StepHeader({
  title,
  unit,
  onPrevious,
  onNext,
}: {
  title: string;
  unit: string;
  onPrevious?: () => void;
  onNext?: () => void;
}) {
  return (
    <div className="flex items-center justify-between px-2">
      <IconButton label={`Previous ${unit}`} disabled={!onPrevious} onClick={onPrevious} className="disabled:opacity-30">
        <ChevronLeft className="size-5" />
      </IconButton>
      <h3 className="type-heading text-[20px]" aria-live="polite">
        {title}
      </h3>
      <IconButton label={`Next ${unit}`} disabled={!onNext} onClick={onNext} className="disabled:opacity-30">
        <ChevronRight className="size-5" />
      </IconButton>
    </div>
  );
}

function MiniMonth({ month, counts }: { month: string; counts: Map<string, number> }) {
  const end = monthEnd(month);
  return (
    <span aria-hidden className="mt-1.5 grid grid-cols-7 gap-[2px]">
      {monthDays(month).map((date) => (
        <span
          key={date}
          className="aspect-square rounded-[2px]"
          style={{
            backgroundColor: date < month || date > end || date > STUDY_TODAY ? "transparent" : heat(counts.get(date) ?? 0),
          }}
        />
      ))}
    </span>
  );
}

/** The year as twelve small heat months, like a calendar's year view. */
function YearView({ counts, onMonth }: { counts: Map<string, number>; onMonth: (month: string) => void }) {
  const { state } = useStudy();
  return (
    <div role="group" aria-label={STUDY_TODAY.slice(0, 4)} className="grid grid-cols-3 gap-x-4 gap-y-5 px-4">
      {YEAR_MONTHS.map((month) => {
        const ahead = !MONTHS.includes(month);
        const done = ahead ? 0 : monthSummary(state, month).done;
        return (
          <button
            key={month}
            type="button"
            disabled={ahead}
            aria-label={`${formatDate(month, "MMMM")}: ${ahead ? "nothing yet" : sessionsText(done)}`}
            onClick={() => onMonth(month)}
            className="mx-press text-left disabled:opacity-40"
          >
            <span className={cn("block text-[14px] font-semibold", month === THIS_MONTH && "text-today")}>
              {formatDate(month, "MMM")}
            </span>
            <MiniMonth month={month} counts={counts} />
            <span className="mt-1 block text-[12px] tabular-nums text-muted-foreground">{ahead ? " " : done}</span>
          </button>
        );
      })}
    </div>
  );
}

/** One month as a heat calendar; a day opens the day. */
function MonthView({
  month,
  counts,
  onMonth,
  onDay,
}: {
  month: string;
  counts: Map<string, number>;
  onMonth: (month: string) => void;
  onDay: (date: string) => void;
}) {
  const { state } = useStudy();
  const summary = monthSummary(state, month);
  const index = MONTHS.indexOf(month);
  const end = monthEnd(month);
  return (
    <div>
      <StepHeader
        title={formatDate(month, "MMMM yyyy")}
        unit="month"
        onPrevious={index < MONTHS.length - 1 ? () => onMonth(MONTHS[index + 1]) : undefined}
        onNext={index > 0 ? () => onMonth(MONTHS[index - 1]) : undefined}
      />
      <p className="px-4 pb-3 text-center text-[14px] text-muted-foreground">
        {sessionsText(summary.done)} · {summary.activeDays} active days
      </p>
      <div className="grid grid-cols-7 gap-1.5 px-4 pb-1" aria-hidden>
        {WEEKDAY_LETTER.map((letter, column) => (
          <span key={column} className="text-center text-[11px] font-medium text-muted-foreground">
            {letter}
          </span>
        ))}
      </div>
      <div role="group" aria-label={`${formatDate(month, "MMMM")} days`} className="grid grid-cols-7 gap-1.5 px-4">
        {monthDays(month).map((date) => {
          if (date < month || date > end) return <span key={date} aria-hidden />;
          const count = counts.get(date) ?? 0;
          const ahead = date > STUDY_TODAY;
          return (
            <button
              key={date}
              type="button"
              disabled={ahead}
              aria-label={`${formatDate(date, "EEEE, MMM d")}: ${ahead ? "ahead" : sessionsText(count)}`}
              onClick={() => onDay(date)}
              className="mx-press flex flex-col items-center gap-1 disabled:opacity-40"
            >
              <span
                className={cn(
                  "text-[11px] tabular-nums text-muted-foreground",
                  date === STUDY_TODAY && "font-semibold text-today"
                )}
              >
                {Number(date.slice(8))}
              </span>
              <span
                className={cn("aspect-square w-full rounded-[8px]", ahead && "border border-dashed border-ghost-line")}
                style={ahead ? undefined : { backgroundColor: heat(count) }}
              />
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** One day: what was planned and what got done. */
function DayView({ date, onDay }: { date: string; onDay: (date: string) => void }) {
  const { state } = useStudy();
  const sessions = daySessions(state, date).filter((session) => session.draft !== "let-go");
  const done = sessions.filter((session) => session.done).length;
  return (
    <div>
      <StepHeader
        title={formatDate(date, "EEEE, MMMM d")}
        unit="day"
        onPrevious={date > FIRST_ACTIVE_DATE ? () => onDay(shiftDate(date, -1)) : undefined}
        onNext={date < STUDY_TODAY ? () => onDay(shiftDate(date, 1)) : undefined}
      />
      <p className="px-4 pb-3 text-center text-[14px] text-muted-foreground">
        {sessions.length === 0 ? "Rest day" : `${done} of ${sessions.length} done`}
      </p>
      {sessions.length > 0 ? (
        <ListGroup>
          {sessions.map((session) => (
            <ListRow
              key={session.id}
              leading={<GoalGlyph goal={session.goal} size={34} />}
              title={session.goal.title}
              titleClassName={cn(!session.done && "text-muted-foreground")}
              subtitle={`${formatTime(session.time)} · ${STATUS_LABEL[session.status]}`}
              chevron={false}
            />
          ))}
        </ListGroup>
      ) : null}
    </div>
  );
}

/** Growth as one zoomable calendar: the year, a month, a day. Tapping goes in; the control comes back out. */
export function TimelineGrowth() {
  const { state } = useStudy();
  const reduced = Boolean(useReducedMotion());
  const [zoom, setZoom] = useState<Zoom>("month");
  const [month, setMonth] = useState(THIS_MONTH);
  const [day, setDay] = useState(STUDY_TODAY);
  const counts = dailyCounts(state);

  const openMonth = (next: string) => {
    setMonth(next);
    setZoom("month");
  };
  const openDay = (next: string) => {
    setDay(next);
    setMonth(monthOf(next));
    setZoom("day");
  };

  const view: ReactNode =
    zoom === "year" ? (
      <YearView counts={counts} onMonth={openMonth} />
    ) : zoom === "month" ? (
      <MonthView month={month} counts={counts} onMonth={setMonth} onDay={openDay} />
    ) : (
      <DayView date={day} onDay={openDay} />
    );

  return (
    <Screen title="Growth" large trailing={<ProfileButton />}>
      <div className="px-4 pb-4">
        <SegmentedControl
          label="Zoom"
          options={ZOOMS}
          value={zoom}
          onChange={(next) => {
            if (next === "day" && monthOf(day) !== month) setDay(month === THIS_MONTH ? STUDY_TODAY : monthEnd(month));
            setZoom(next);
          }}
          className="w-full"
        />
      </div>
      {reduced ? (
        view
      ) : (
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={zoom}
            initial={{ opacity: 0, scale: 0.94 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 1.04 }}
            transition={{ duration: 0.18 }}
          >
            {view}
          </motion.div>
        </AnimatePresence>
      )}
      <Section title="Records">
        <RecordGrid />
      </Section>
    </Screen>
  );
}
