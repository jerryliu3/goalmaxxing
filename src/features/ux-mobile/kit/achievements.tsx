"use client";

import { Award } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatNumber } from "@/features/ux-mobile/kit/blocks";
import { categoryInk } from "@/features/ux-mobile/kit/color";
import { ListGroup, ProgressBar, Stat } from "@/features/ux-mobile/kit/primitives";
import { formatDate } from "@/features/ux-mobile/format";
import { medalProgress, records, weeklyTotals } from "@/features/ux-mobile/model";
import { STUDY_MEDALS } from "@/features/ux-mobile/seed";
import { useStudy } from "@/features/ux-mobile/study-state";

/** Twelve weeks, one square each; this week is ringed. */
export function StreakWeeks({ className }: { className?: string }) {
  const { state } = useStudy();
  const weeks = weeklyTotals(state, 12);
  return (
    <div className={className}>
      <div className="grid grid-cols-12 gap-1.5" aria-hidden>
        {weeks.map((week, index) => (
          <span
            key={week.weekStart}
            className={cn(
              "aspect-square rounded-md",
              week.done > 0 ? "bg-primary" : "bg-muted",
              index === weeks.length - 1 && "ring-2 ring-foreground ring-offset-2 ring-offset-card"
            )}
          />
        ))}
      </div>
      <div className="mt-1.5 flex justify-between text-[11px] text-muted-foreground">
        <span>{formatDate(weeks[0].weekStart, "MMM d")}</span>
        <span>This week</span>
      </div>
    </div>
  );
}

export function RecordGrid() {
  const { state } = useStudy();
  const stats = records(state);
  const items = [
    { label: "Longest streak", value: `${stats.bestStreakDays} days` },
    { label: "Best week", value: `${stats.bestWeekPct}%` },
    { label: "Goals finished", value: String(stats.goalsFinished) },
    { label: "Sessions", value: formatNumber(stats.lifetimeSessions) },
  ];
  return (
    <div className="mx-4 grid grid-cols-2 gap-2">
      {items.map((item) => (
        <Stat key={item.label} className="rounded-[20px] bg-card p-3.5" label={item.label} value={item.value} />
      ))}
    </div>
  );
}

/** Earned medals with their date; the rest with tiered progress toward the next. */
export function MedalList() {
  const { state } = useStudy();
  return (
    <ListGroup>
      {STUDY_MEDALS.map((medal) => {
        const progress = medalProgress(state, medal);
        return (
          <div key={medal.id} className="flex items-center gap-3 px-4 py-3">
            <span
              className={cn(
                "grid size-11 shrink-0 place-items-center rounded-2xl",
                medal.earnedOn ? "text-primary-foreground" : "bg-muted text-muted-foreground"
              )}
              style={
                medal.earnedOn
                  ? { backgroundColor: medal.category ? categoryInk(medal.category) : "var(--primary)" }
                  : undefined
              }
            >
              <Award className="size-5" aria-hidden />
            </span>
            <div className="min-w-0 flex-1">
              <div className="type-item truncate text-[16px]">{medal.label}</div>
              {progress ? (
                <>
                  <ProgressBar
                    value={progress.value}
                    target={progress.target}
                    label={`${medal.label} progress`}
                    className="mt-1.5"
                  />
                  <div className="mt-1 text-[12px] tabular-nums text-muted-foreground">
                    {formatNumber(Math.min(progress.value, progress.target))} of {formatNumber(progress.target)}
                  </div>
                </>
              ) : (
                <div className="text-[13px] text-muted-foreground">
                  {medal.earnedOn ? `Earned ${formatDate(medal.earnedOn, "MMM d")}` : medal.detail}
                </div>
              )}
            </div>
          </div>
        );
      })}
    </ListGroup>
  );
}
