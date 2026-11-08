"use client";

import { useState } from "react";
import { CanvasRoot, CanvasSheet, DayRows, summarizeDay } from "@/features/ux-mobile/concepts/terrain/terrain-shell";
import { Heatmap } from "@/features/ux-mobile/kit/charts";
import { Stat } from "@/features/ux-mobile/kit/primitives";
import { formatDate, weekOfLabel, weekStartOf } from "@/features/ux-mobile/format";
import { daySessions, heatmapWeeks, records, weeklyTotals } from "@/features/ux-mobile/model";
import { STUDY_TODAY } from "@/features/ux-mobile/seed";
import { useStudy } from "@/features/ux-mobile/study-state";

const WEEKS = 13;

export function TerrainGrowth() {
  const { state } = useStudy();
  const [date, setDate] = useState(STUDY_TODAY);
  const weeks = heatmapWeeks(state, WEEKS);
  const stats = records(state);
  const day = summarizeDay(date, daySessions(state, date));
  const weekStart = weekStartOf(date);
  const week = weeklyTotals(state, WEEKS).find((total) => total.weekStart === weekStart);
  const months = weeks.map((column, index) => {
    const month = formatDate(column[0].date, "MMM");
    return index === 0 || month !== formatDate(weeks[index - 1][0].date, "MMM") ? month : "";
  });

  return (
    <CanvasRoot
      title="Growth"
      sheet={
        <CanvasSheet
          title={`${formatDate(date, "EEE, MMM d")} · ${day.done} ${day.done === 1 ? "session" : "sessions"}`}
          subtitle={week ? `${weekOfLabel(weekStart)}: ${week.done} of ${week.planned}` : undefined}
        >
          <DayRows sessions={day.sessions} record />
        </CanvasSheet>
      }
    >
      <div className="grid grid-cols-3 gap-2 px-4">
        <Stat label="Day streak" value={stats.currentStreakDays} className="rounded-[18px] bg-card p-3" />
        <Stat label="Best streak" value={stats.bestStreakDays} className="rounded-[18px] bg-card p-3" />
        <Stat label="Level" value={stats.level} className="rounded-[18px] bg-card p-3" />
      </div>
      <div className="mx-4 mt-3 rounded-[22px] bg-card p-3">
        <div className="mb-1.5 flex gap-1 text-[11px] text-muted-foreground" aria-hidden>
          {months.map((month, index) => (
            <span key={index} className="w-[22px] shrink-0 overflow-visible whitespace-nowrap">
              {month}
            </span>
          ))}
        </div>
        <Heatmap weeks={weeks} cell={22} gap={4} selected={date} onSelect={setDate} label="Last 13 weeks" />
        <p className="mt-2 text-[12px] text-muted-foreground">Tap a day to see what happened.</p>
      </div>
    </CanvasRoot>
  );
}
