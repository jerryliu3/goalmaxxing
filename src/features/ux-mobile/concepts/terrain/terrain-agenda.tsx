"use client";

import { useState } from "react";
import {
  CanvasRoot,
  CanvasSheet,
  DayRows,
  dayName,
  SheetSection,
} from "@/features/ux-mobile/concepts/terrain/terrain-shell";
import { ProfileButton } from "@/features/ux-mobile/kit/blocks";
import { Pips } from "@/features/ux-mobile/kit/charts";
import { MonthGrid } from "@/features/ux-mobile/kit/month-grid";
import { ListGroup, ListRow } from "@/features/ux-mobile/kit/primitives";
import { formatDate, WEEK_DATES } from "@/features/ux-mobile/format";
import { daySessions, summarizeDay } from "@/features/ux-mobile/model";
import { STUDY_TODAY } from "@/features/ux-mobile/seed";
import { useStudy } from "@/features/ux-mobile/study-state";

const MONTH_START = "2026-10-01";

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
      <MonthGrid monthStart={MONTH_START} selected={date} onSelect={setDate} />
    </CanvasRoot>
  );
}
