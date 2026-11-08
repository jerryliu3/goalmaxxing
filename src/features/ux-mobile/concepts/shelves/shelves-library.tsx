"use client";

import { useState } from "react";
import { ArrowDownAZ, LayoutList, Layers, Pin, Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import { CoachButton, GoalPlanList } from "@/features/ux-mobile/kit/blocks";
import { useMobileNav } from "@/features/ux-mobile/kit/nav-context";
import {
  Chip,
  ChipRow,
  GoalGlyph,
  HoldComplete,
  IconButton,
  ListGroup,
  ListRow,
  Section,
  Tile,
} from "@/features/ux-mobile/kit/primitives";
import { Screen } from "@/features/ux-mobile/kit/screen";
import { dayLabel, formatDate, formatTime, shiftDate } from "@/features/ux-mobile/format";
import {
  cadenceLabel,
  daySessions,
  goalById,
  goalLifetime,
  goalNext,
  goalWeek,
  isPinned,
  MAX_PINS,
  pinnedCount,
} from "@/features/ux-mobile/model";
import { STUDY_FINISHED_GOALS, STUDY_GOALS, STUDY_TODAY, type StudyGoal } from "@/features/ux-mobile/seed";
import { useStudy } from "@/features/ux-mobile/study-state";

const FILTERS = [
  { key: "goals", label: "Goals" },
  { key: "tasks", label: "Tasks" },
  { key: "finished", label: "Finished" },
] as const;

type Filter = (typeof FILTERS)[number]["key"];

/** Pin or unpin from anywhere, holding to the four-pin limit. */
function usePinToggle() {
  const { state, dispatch } = useStudy();
  const nav = useMobileNav();
  return (goal: StudyGoal) => {
    const pinned = isPinned(state, goal);
    if (!pinned && pinnedCount(state) >= MAX_PINS) {
      nav.toast(`Up to ${MAX_PINS} pins. Unpin one first.`);
      return;
    }
    dispatch({ type: "toggle-pin", id: goal.id });
    nav.toast(pinned ? `Unpinned ${goal.title}` : `Pinned ${goal.title}`);
  };
}

export function ShelvesLibrary() {
  const { state } = useStudy();
  const nav = useMobileNav();
  const togglePin = usePinToggle();
  const [filter, setFilter] = useState<Filter>("goals");
  const [alphabetical, setAlphabetical] = useState(false);
  const [grid, setGrid] = useState(false);

  const goals = STUDY_GOALS.filter((goal) => (filter === "tasks" ? goal.kind === "task" : goal.kind !== "task"));
  const sorted = alphabetical ? [...goals].sort((left, right) => left.title.localeCompare(right.title)) : goals;
  const ordered = [...sorted.filter((goal) => isPinned(state, goal)), ...sorted.filter((goal) => !isPinned(state, goal))];
  const menu = (goal: StudyGoal) => () =>
    nav.showMenu({
      title: goal.title,
      items: [
        { label: isPinned(state, goal) ? "Unpin" : "Pin", icon: Pin, onSelect: () => togglePin(goal) },
        { label: "Open", onSelect: () => nav.push("goal", { id: goal.id }) },
      ],
    });

  return (
    <Screen
      title="Library"
      large
      trailing={
        <IconButton label="New goal" variant="tinted" onClick={() => nav.openSheet("new-goal")}>
          <Plus className="size-5" />
        </IconButton>
      }
    >
      <ChipRow>
        {FILTERS.map((item) => (
          <Chip key={item.key} selected={filter === item.key} onClick={() => setFilter(item.key)}>
            {item.label}
          </Chip>
        ))}
      </ChipRow>

      {filter === "finished" ? (
        <ListGroup className="mt-4">
          {STUDY_FINISHED_GOALS.map((goal) => (
            <ListRow
              key={goal.id}
              title={goal.title}
              subtitle={`Finished ${formatDate(goal.finishedOn, "MMM d")} · ${goal.sessions} sessions`}
              chevron={false}
            />
          ))}
        </ListGroup>
      ) : (
        <>
          <div className="mt-3 flex items-center justify-between px-4">
            <button
              type="button"
              onClick={() => setAlphabetical(!alphabetical)}
              className="mx-press inline-flex items-center gap-1.5 text-[14px] font-medium"
            >
              <ArrowDownAZ className="size-4" aria-hidden />
              {alphabetical ? "A to Z" : "Your order"}
            </button>
            <IconButton label={grid ? "Show as list" : "Show as grid"} onClick={() => setGrid(!grid)}>
              {grid ? <LayoutList className="size-5" /> : <Layers className="size-5" />}
            </IconButton>
          </div>
          {grid ? (
            <div className="mx-4 mt-2 grid grid-cols-2 gap-3">
              {ordered.map((goal) => (
                <Tile
                  key={goal.id}
                  label={goal.title}
                  onPress={() => nav.push("goal", { id: goal.id })}
                  onLongPress={menu(goal)}
                >
                  <GoalGlyph goal={goal} size={160} className="rounded-[16px]" />
                  <div className="mt-2 flex items-center gap-1.5">
                    {isPinned(state, goal) ? <PinnedMark /> : null}
                    <span className="truncate text-[15px] font-semibold">{goal.title}</span>
                  </div>
                  <div className="text-[13px] text-muted-foreground">{cadenceLabel(goal)}</div>
                </Tile>
              ))}
            </div>
          ) : (
            <div className="mt-1">
              {ordered.map((goal) => (
                <ListRow
                  key={goal.id}
                  leading={<GoalGlyph goal={goal} size={56} className="rounded-[8px]" />}
                  title={goal.title}
                  subtitle={
                    <span className="flex items-center gap-1.5">
                      {isPinned(state, goal) ? <PinnedMark /> : null}
                      {cadenceLabel(goal)}
                    </span>
                  }
                  onPress={() => nav.push("goal", { id: goal.id })}
                  onLongPress={menu(goal)}
                  chevron={false}
                />
              ))}
            </div>
          )}
          <p className="px-4 pt-4 text-[13px] text-muted-foreground">Hold a goal to pin it. Up to {MAX_PINS} pins sit on top.</p>
        </>
      )}
    </Screen>
  );
}

function PinnedMark() {
  return (
    <>
      <Pin className="size-3.5 shrink-0 text-primary" aria-hidden />
      <span className="sr-only">Pinned,</span>
    </>
  );
}

/** A goal laid out like a playlist: art, one big action, sessions as tracks. */
export function ShelvesGoalScreen({ goalId }: { goalId: string }) {
  const { state } = useStudy();
  const togglePin = usePinToggle();
  const goal = goalById(goalId);
  const week = goalWeek(state, goalId);
  const next = goalNext(state, goalId);
  const pinned = isPinned(state, goal);
  const later = Array.from({ length: 14 }, (_, index) => shiftDate(STUDY_TODAY, index + 4))
    .flatMap((date) => daySessions(state, date))
    .filter((session) => session.goal.id === goalId)
    .slice(0, 4);

  return (
    <Screen title={goal.title} trailing={<CoachButton question={`How is ${goal.title} going?`} />}>
      <div className="flex flex-col items-center px-6 pt-2">
        <GoalGlyph goal={goal} size={184} className="rounded-[20px] shadow-lg" />
      </div>
      <div className="mt-5 flex items-end gap-3 px-4">
        <div className="min-w-0 flex-1">
          <div className="type-heading truncate text-[26px] leading-tight">{goal.title}</div>
          <div className="text-[14px] text-muted-foreground">
            {cadenceLabel(goal)} · {goalLifetime(state, goalId)} sessions
          </div>
          <button
            type="button"
            aria-pressed={pinned}
            onClick={() => togglePin(goal)}
            className={cn(
              "mx-press mt-2 inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[13px] font-medium",
              pinned ? "border-transparent bg-selection text-selection-foreground" : "border-border"
            )}
          >
            <Pin className="size-3.5" aria-hidden />
            {pinned ? "Pinned" : "Pin"}
          </button>
        </div>
        {next ? <HoldComplete session={next} size="lg" /> : null}
      </div>

      {week.sessions.length > 0 ? (
        <Section title="This week">
          <ListGroup>
            {week.sessions.map((session, index) => (
              <ListRow
                key={session.id}
                leading={
                  <span className="w-5 text-center text-[15px] tabular-nums text-muted-foreground">{index + 1}</span>
                }
                title={`${dayLabel(session.date)} · ${formatTime(session.time)}`}
                titleClassName={cn(session.done && "text-muted-foreground")}
                subtitle={session.done ? "Done" : session.status === "missed" ? "Missed" : undefined}
                chevron={false}
                trailing={session.status === "missed" ? null : <HoldComplete session={session} size="sm" />}
              />
            ))}
          </ListGroup>
        </Section>
      ) : null}

      {later.length > 0 ? (
        <Section title="Coming up">
          <ListGroup>
            {later.map((session) => (
              <ListRow key={session.id} title={`${dayLabel(session.date)} · ${formatTime(session.time)}`} chevron={false} />
            ))}
          </ListGroup>
        </Section>
      ) : null}

      <Section title="About">
        <GoalPlanList goal={goal} />
      </Section>
    </Screen>
  );
}
