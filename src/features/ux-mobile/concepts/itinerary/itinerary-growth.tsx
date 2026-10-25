"use client";

import { Check, Stamp } from "lucide-react";
import type { GoalCategoryKey } from "@cadence/shared/brand";
import { ProfileButton } from "@/features/ux-mobile/kit/blocks";
import { SegmentBar } from "@/features/ux-mobile/kit/charts";
import { categoryInk } from "@/features/ux-mobile/kit/color";
import { useMobileNav } from "@/features/ux-mobile/kit/nav-context";
import { GoalGlyph, ListGroup, ListRow, Section, SnapRow, Stat, Tile } from "@/features/ux-mobile/kit/primitives";
import { Screen } from "@/features/ux-mobile/kit/screen";
import { formatDate } from "@/features/ux-mobile/format";
import { activeMonths, monthSummary } from "@/features/ux-mobile/model";
import { STUDY_FINISHED_GOALS, STUDY_GOALS } from "@/features/ux-mobile/seed";
import { useStudy } from "@/features/ux-mobile/study-state";

type MonthSummary = ReturnType<typeof monthSummary>;

const STAMP_TILT = [-6, 4, -2, 7, -4, 3];

function sessionsText(count: number) {
  return `${count} ${count === 1 ? "session" : "sessions"}`;
}

function monthLabel(month: string) {
  return formatDate(month, "MMMM yyyy");
}

function categoryMix(summary: MonthSummary) {
  const totals = new Map<GoalCategoryKey, number>();
  for (const row of summary.goals) totals.set(row.goal.category, (totals.get(row.goal.category) ?? 0) + row.count);
  return [...totals].map(([category, value]) => ({ key: category, value, color: categoryInk(category) }));
}

/** Your journey as months you can open, and every finished goal as a stamp. */
export function ItineraryGrowth() {
  const { state } = useStudy();
  const nav = useMobileNav();
  const [current, ...past] = activeMonths().map((month) => monthSummary(state, month));
  const open = (summary: MonthSummary) => nav.push("month", { month: summary.monthStart });

  return (
    <Screen title="Journey" large trailing={<ProfileButton />}>
      <Section title="This month" className="mt-3">
        <Tile
          label={`${monthLabel(current.monthStart)}: ${sessionsText(current.done)} so far`}
          onPress={() => open(current)}
          className="mx-4 bg-card p-5"
        >
          <div className="text-[13px] font-semibold uppercase tracking-wide text-muted-foreground">
            {formatDate(current.monthStart, "MMMM")}
          </div>
          <div className="mt-1 flex gap-8">
            <Stat label="Sessions" value={current.done} />
            <Stat label="Active days" value={current.activeDays} />
          </div>
          <SegmentBar segments={categoryMix(current)} label="Sessions by category this month" className="mt-4" />
          <div className="mt-4 flex items-center gap-2">
            {current.goals.slice(0, 4).map(({ goal }) => (
              <GoalGlyph key={goal.id} goal={goal} size={30} />
            ))}
            <span className="ml-1 text-[13px] text-muted-foreground">
              Most: {current.goals[0]?.goal.title ?? "nothing yet"}
            </span>
          </div>
        </Tile>
      </Section>

      <Section title="Earlier">
        <SnapRow label="Earlier months">
          {past.map((summary) => (
            <Tile
              key={summary.monthStart}
              label={`${monthLabel(summary.monthStart)}: ${sessionsText(summary.done)}`}
              onPress={() => open(summary)}
              className="h-[150px] w-[148px] bg-card p-4"
            >
              <div className="text-[13px] font-semibold uppercase tracking-wide text-muted-foreground">
                {formatDate(summary.monthStart, "MMM")}
              </div>
              <div className="type-stat mt-1 text-[30px] leading-none tabular-nums">{summary.done}</div>
              <div className="text-[13px] text-muted-foreground">sessions</div>
              <SegmentBar segments={categoryMix(summary)} height={6} label={`${monthLabel(summary.monthStart)} by category`} className="mt-3" />
              {summary.finished.length > 0 ? (
                <div className="mt-2 flex items-center gap-1 text-[12px] font-medium">
                  <Stamp className="size-3.5" aria-hidden />
                  {summary.finished.length} finished
                </div>
              ) : null}
            </Tile>
          ))}
        </SnapRow>
      </Section>

      <Section title="Passport">
        <p className="-mt-1 mb-3 px-4 text-[13px] text-muted-foreground">A stamp for every goal you finished.</p>
        <ul aria-label="Passport stamps" className="grid grid-cols-3 gap-3 px-4">
          {STUDY_FINISHED_GOALS.map((goal, index) => {
            const ink = categoryInk(goal.category);
            return (
              <li
                key={goal.id}
                aria-label={`${goal.title}, finished ${formatDate(goal.finishedOn, "MMM d, yyyy")}`}
                className="grid aspect-square place-items-center rounded-full border-2 border-dashed p-2 text-center"
                style={{ borderColor: ink, color: ink, rotate: `${STAMP_TILT[index % STAMP_TILT.length]}deg` }}
              >
                <span aria-hidden>
                  <span className="block text-[11px] font-bold uppercase leading-tight tracking-wide">{goal.title}</span>
                  <span className="mt-1 block text-[10px] font-semibold uppercase tracking-widest opacity-80">
                    {formatDate(goal.finishedOn, "MMM yyyy")}
                  </span>
                </span>
              </li>
            );
          })}
        </ul>
      </Section>
    </Screen>
  );
}

/** One month, opened: what you did, which goals carried it, and what you reached. */
export function ItineraryMonthScreen({ month }: { month: string }) {
  const { state } = useStudy();
  const nav = useMobileNav();
  const summary = monthSummary(state, month);
  const ongoing = month === activeMonths()[0];
  const started = STUDY_GOALS.filter((goal) => goal.startedOn.slice(0, 7) === month.slice(0, 7));

  return (
    <Screen title={monthLabel(month)}>
      <div className="mx-4 grid grid-cols-2 gap-3">
        <div className="rounded-[20px] bg-card p-4">
          <Stat label="Sessions" value={summary.done} detail={ongoing ? "So far" : undefined} />
        </div>
        <div className="rounded-[20px] bg-card p-4">
          <Stat label="Active days" value={summary.activeDays} />
        </div>
      </div>
      {summary.goals.length > 0 ? (
        <Section title="By category">
          <div className="px-4">
            <SegmentBar segments={categoryMix(summary)} height={12} label={`${monthLabel(month)} by category`} />
          </div>
        </Section>
      ) : null}

      <Section title="Top goals">
        {summary.goals.length > 0 ? (
          <ListGroup>
            {summary.goals.slice(0, 5).map(({ goal, count }) => (
              <ListRow
                key={goal.id}
                leading={<GoalGlyph goal={goal} size={36} />}
                title={goal.title}
                subtitle={sessionsText(count)}
                onPress={() => nav.push("goal", { id: goal.id })}
              />
            ))}
          </ListGroup>
        ) : (
          <p className="px-4 text-[15px] text-muted-foreground">No sessions this month.</p>
        )}
      </Section>

      {summary.milestones.length + summary.finished.length + started.length > 0 ? (
        <Section title="Highlights">
          <ListGroup>
            {summary.finished.map((goal) => (
              <ListRow
                key={goal.id}
                leading={<Stamp className="size-5" style={{ color: categoryInk(goal.category) }} aria-hidden />}
                title={`Finished ${goal.title}`}
                subtitle={`${formatDate(goal.finishedOn, "MMM d")} · ${goal.weeks} weeks`}
                chevron={false}
              />
            ))}
            {summary.milestones.map(({ goal, milestone }) => (
              <ListRow
                key={milestone.id}
                leading={<Check className="size-5" style={{ color: categoryInk(goal.category) }} aria-hidden />}
                title={milestone.label}
                subtitle={`${goal.title} · ${formatDate(milestone.date, "MMM d")}`}
                chevron={false}
              />
            ))}
            {started.map((goal) => (
              <ListRow
                key={goal.id}
                leading={<GoalGlyph goal={goal} size={28} />}
                title={`Started ${goal.title}`}
                subtitle={formatDate(goal.startedOn, "MMM d")}
                chevron={false}
              />
            ))}
          </ListGroup>
        </Section>
      ) : null}
    </Screen>
  );
}
