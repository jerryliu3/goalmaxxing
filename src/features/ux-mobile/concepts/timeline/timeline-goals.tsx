"use client";

import { useRef } from "react";
import { CalendarClock, Check, ChevronRight, Flag } from "lucide-react";
import { animate, motion, useMotionValue, useReducedMotion, useTransform } from "motion/react";
import { getGoalCategoryLabel } from "@/lib/goals/category";
import { cn } from "@/lib/utils";
import { CoachButton, GoalPlanList, ProfileButton, SessionRow, sessionTiming } from "@/features/ux-mobile/kit/blocks";
import { categoryInk } from "@/features/ux-mobile/kit/color";
import { useMobileNav } from "@/features/ux-mobile/kit/nav-context";
import { GoalGlyph, ListGroup, ListRow, Section, useToggleSession } from "@/features/ux-mobile/kit/primitives";
import { Screen } from "@/features/ux-mobile/kit/screen";
import { formatDate } from "@/features/ux-mobile/format";
import { cadenceLabel, goalById, goalNext, goalWeek, type SessionView } from "@/features/ux-mobile/model";
import { STUDY_GOALS, STUDY_TODAY, type StudyGoal, type StudyMilestone } from "@/features/ux-mobile/seed";
import { useStudy } from "@/features/ux-mobile/study-state";

const AREAS = [...new Set(STUDY_GOALS.map((goal) => goal.category))];
const SWIPE_PX = 72;
const PIE_RADIUS = 5;
const PIE_LENGTH = 2 * Math.PI * PIE_RADIUS;

/** Things' progress pie: one outline, and a wedge that fills as the week gets done. */
function Pie({ done, planned, color }: { done: number; planned: number; color: string }) {
  const fraction = planned > 0 ? Math.min(1, done / planned) : 0;
  return (
    <svg width={22} height={22} viewBox="0 0 22 22" aria-hidden className="shrink-0">
      <circle cx={11} cy={11} r={9.5} fill="none" stroke={color} strokeWidth={1.5} />
      <circle
        cx={11}
        cy={11}
        r={PIE_RADIUS}
        fill="none"
        stroke={color}
        strokeWidth={PIE_RADIUS * 2}
        strokeDasharray={`${fraction * PIE_LENGTH} ${PIE_LENGTH}`}
        transform="rotate(-90 11 11)"
      />
    </svg>
  );
}

function weekLine(goal: StudyGoal, done: number, planned: number, next: SessionView | null) {
  if (planned === 0) return cadenceLabel(goal);
  return next ? `${done} of ${planned} · Next ${sessionTiming(next)}` : `${done} of ${planned} · Done for the week`;
}

/**
 * Swipe right to complete the next session, left to move it; long-press for
 * the same actions as a menu.
 */
function GoalRow({ goal }: { goal: StudyGoal }) {
  const { state } = useStudy();
  const nav = useMobileNav();
  const toggle = useToggleSession();
  const reduced = Boolean(useReducedMotion());
  const x = useMotionValue(0);
  const completeCue = useTransform(x, [12, SWIPE_PX], [0, 1]);
  const moveCue = useTransform(x, [-SWIPE_PX, -12], [1, 0]);
  const dragged = useRef(false);
  const week = goalWeek(state, goal.id);
  const next = goalNext(state, goal.id);
  const ink = categoryInk(goal.category);

  const complete = next ? () => toggle(next) : undefined;
  const move = next ? () => nav.openSheet("session", { id: next.id }) : undefined;
  const open = () => nav.push("goal", { id: goal.id });
  const menu = () =>
    nav.showMenu({
      title: goal.title,
      items: [
        ...(complete ? [{ label: "Complete next", icon: Check, onSelect: complete }] : []),
        ...(move ? [{ label: "Move next", icon: CalendarClock, onSelect: move }] : []),
        { label: "Open goal", icon: ChevronRight, onSelect: open },
      ],
    });

  return (
    <div
      className="relative overflow-hidden"
      onClickCapture={(event) => {
        if (!dragged.current) return;
        event.preventDefault();
        event.stopPropagation();
      }}
    >
      {next ? (
        <>
          <motion.div
            aria-hidden
            style={{ opacity: completeCue }}
            className="absolute inset-0 flex items-center gap-2 bg-primary pl-5 text-[15px] font-semibold text-primary-foreground"
          >
            <Check className="size-5" /> Complete
          </motion.div>
          <motion.div
            aria-hidden
            style={{ opacity: moveCue }}
            className="absolute inset-0 flex items-center justify-end gap-2 bg-muted pr-5 text-[15px] font-semibold"
          >
            Move <CalendarClock className="size-5" />
          </motion.div>
        </>
      ) : null}
      <motion.div
        drag={next && !reduced ? "x" : false}
        dragConstraints={{ left: -SWIPE_PX * 1.4, right: SWIPE_PX * 1.4 }}
        dragElastic={0.05}
        dragMomentum={false}
        onDragStart={() => {
          dragged.current = true;
        }}
        onDragEnd={(_, info) => {
          if (info.offset.x > SWIPE_PX) complete?.();
          else if (info.offset.x < -SWIPE_PX) move?.();
          animate(x, 0, { type: "spring", stiffness: 500, damping: 40 });
          window.setTimeout(() => {
            dragged.current = false;
          }, 0);
        }}
        style={{ x }}
        className="relative touch-pan-y bg-card"
      >
        <ListRow
          leading={<Pie done={week.done} planned={week.planned} color={ink} />}
          title={goal.title}
          subtitle={weekLine(goal, week.done, week.planned, next)}
          onPress={open}
          onLongPress={menu}
        />
      </motion.div>
    </div>
  );
}

/** Goals in areas, the way Things groups projects. */
export function TimelineGoals() {
  return (
    <Screen title="Goals" large trailing={<ProfileButton />}>
      {AREAS.map((area) => (
        <Section key={area} title={getGoalCategoryLabel(area, area)} className="mt-5">
          <ListGroup>
            {STUDY_GOALS.filter((goal) => goal.category === area).map((goal) => (
              <GoalRow key={goal.id} goal={goal} />
            ))}
          </ListGroup>
        </Section>
      ))}
      <p className="px-8 pt-5 text-center text-[13px] text-muted-foreground">
        Swipe a goal right to complete its next session, left to move it, or hold it for both.
      </p>
    </Screen>
  );
}

/** Milestones on one line through time, with today marked between what's reached and what's next. */
function MilestoneLine({ goal }: { goal: StudyGoal }) {
  const ink = categoryInk(goal.category);
  const sorted = [...goal.milestones].sort((left, right) => left.date.localeCompare(right.date));
  const split = sorted.findIndex((milestone) => milestone.date > STUDY_TODAY);
  const at = split === -1 ? sorted.length : split;
  const stops: StudyMilestone[] = [
    ...sorted.slice(0, at),
    { id: "today", label: "Today", date: STUDY_TODAY, done: false },
    ...sorted.slice(at),
  ];
  return (
    <ol className="mx-4 rounded-[22px] bg-card px-4 py-2">
      {stops.map((stop, index) => {
        const today = stop.id === "today";
        return (
          <li key={stop.id} className="relative flex items-center gap-3 py-2.5">
            {index < stops.length - 1 ? (
              <span aria-hidden className="absolute -bottom-3 left-[11px] top-1/2 w-px bg-border" />
            ) : null}
            {today ? (
              <span aria-hidden className="relative grid size-6 shrink-0 place-items-center">
                <span className="size-2.5 rounded-full bg-today" />
              </span>
            ) : (
              <span
                aria-hidden
                className={cn(
                  "relative grid size-6 shrink-0 place-items-center rounded-full",
                  !stop.done && "border border-border bg-card text-muted-foreground"
                )}
                style={stop.done ? { backgroundColor: ink, color: "var(--card)" } : undefined}
              >
                {stop.done ? <Check className="size-3.5" strokeWidth={3} /> : <Flag className="size-3" />}
              </span>
            )}
            <span className="min-w-0">
              <span className={cn("block text-[15px]", today ? "font-semibold text-today" : "font-medium")}>
                {stop.label}
              </span>
              <span className="block text-[13px] text-muted-foreground">
                {today ? "" : stop.done ? "Reached " : "Planned for "}
                {formatDate(stop.date, "MMM d")}
              </span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/** A goal page in time order: this week's sessions, the milestones line, then the plan. */
export function TimelineGoalScreen({ goalId }: { goalId: string }) {
  const { state } = useStudy();
  const goal = goalById(goalId);
  const week = goalWeek(state, goal.id);

  return (
    <Screen title={goal.title} trailing={<CoachButton question={`How is ${goal.title} going?`} />}>
      <div className="flex items-center gap-3 px-4 pt-2">
        <GoalGlyph goal={goal} size={48} />
        <div className="min-w-0">
          <div className="type-heading truncate text-[22px]">{goal.title}</div>
          <div className="text-[14px] text-muted-foreground">
            {getGoalCategoryLabel(goal.category, goal.category)} · {cadenceLabel(goal)}
          </div>
        </div>
      </div>

      <Section title="This week">
        {week.sessions.length > 0 ? (
          <ListGroup>
            {week.sessions.map((session) => (
              <SessionRow key={session.id} session={session} />
            ))}
          </ListGroup>
        ) : (
          <p className="px-4 text-[15px] text-muted-foreground">Nothing planned this week.</p>
        )}
      </Section>

      {goal.milestones.length > 0 ? (
        <Section title="Milestones">
          <MilestoneLine goal={goal} />
        </Section>
      ) : null}

      <Section title="The plan">
        <GoalPlanList goal={goal} />
      </Section>
    </Screen>
  );
}
