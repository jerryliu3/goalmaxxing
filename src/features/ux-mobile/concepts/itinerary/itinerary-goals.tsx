"use client";

import { useRef, useState } from "react";
import {
  Briefcase,
  Check,
  CircleDot,
  Compass,
  Dumbbell,
  Flag,
  Heart,
  HeartHandshake,
  Leaf,
  TrendingUp,
  type LucideIcon,
} from "lucide-react";
import type { GoalCategoryKey } from "@cadence/shared/brand";
import { getGoalCategoryLabel } from "@/lib/goals/category";
import { cn } from "@/lib/utils";
import { CoachButton, GoalPlanList, ProfileButton, usePinToggle } from "@/features/ux-mobile/kit/blocks";
import { Pips } from "@/features/ux-mobile/kit/charts";
import { categoryInk, categoryTile } from "@/features/ux-mobile/kit/color";
import { useMobileNav } from "@/features/ux-mobile/kit/nav-context";
import { goalIcon, HoldComplete, ListGroup, ListRow, Section } from "@/features/ux-mobile/kit/primitives";
import { Screen } from "@/features/ux-mobile/kit/screen";
import { dayLabel, formatDate, formatTime } from "@/features/ux-mobile/format";
import {
  cadenceLabel,
  goalById,
  goalLifetime,
  goalNext,
  goalWeek,
  isPinned,
  type StudyState,
} from "@/features/ux-mobile/model";
import { STUDY_GOALS, type StudyGoal } from "@/features/ux-mobile/seed";
import { useStudy } from "@/features/ux-mobile/study-state";
import { BottomBar, WeekStops } from "@/features/ux-mobile/concepts/itinerary/itinerary-parts";
import { PlanPill } from "@/features/ux-mobile/concepts/itinerary/itinerary-plan";

type CategoryFilter = GoalCategoryKey | "all";

const CATEGORY_ICONS: Record<GoalCategoryKey, LucideIcon> = {
  health: Dumbbell,
  career: Briefcase,
  personal: Leaf,
  relationships: HeartHandshake,
  finance: TrendingUp,
  other: CircleDot,
};

const TABS: { key: CategoryFilter; label: string; icon: LucideIcon }[] = [
  { key: "all", label: "All", icon: Compass },
  ...[...new Set(STUDY_GOALS.map((goal) => goal.category))].map((key) => ({
    key,
    label: getGoalCategoryLabel(key, key),
    icon: CATEGORY_ICONS[key],
  })),
];

const FACES = ["Cover", "This week", "Next up"] as const;

function sessionsSince(state: StudyState, goal: StudyGoal) {
  const count = goalLifetime(state, goal.id);
  return `${count} ${count === 1 ? "session" : "sessions"} since ${formatDate(goal.startedOn, "MMM yyyy")}`;
}

/** Goals as listings: a category bar on top, then big cards you can swipe through. */
export function ItineraryGoals() {
  const [category, setCategory] = useState<CategoryFilter>("all");
  const goals = STUDY_GOALS.filter((goal) => category === "all" || goal.category === category);
  return (
    <Screen title="Goals" trailing={<ProfileButton />}>
      <div className="pt-1">
        <PlanPill />
      </div>
      <CategoryTabs value={category} onChange={setCategory} />
      <div className="space-y-8 px-4 pt-5">
        {goals.map((goal) => (
          <ListingCard key={goal.id} goal={goal} />
        ))}
      </div>
    </Screen>
  );
}

function CategoryTabs({ value, onChange }: { value: CategoryFilter; onChange: (value: CategoryFilter) => void }) {
  return (
    <div
      role="group"
      aria-label="Categories"
      className="mt-3 flex gap-6 overflow-x-auto border-b border-border px-5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      {TABS.map(({ key, label, icon: Icon }) => {
        const selected = value === key;
        return (
          <button
            key={key}
            type="button"
            aria-pressed={selected}
            onClick={() => onChange(key)}
            className={cn(
              "mx-press relative flex shrink-0 flex-col items-center gap-1.5 pb-2.5 pt-1 text-[12px]",
              selected ? "font-semibold text-foreground" : "text-muted-foreground"
            )}
          >
            <Icon
              className={cn("size-6 transition-transform duration-200 motion-reduce:transition-none", selected && "scale-110")}
              strokeWidth={selected ? 2 : 1.6}
              aria-hidden
            />
            {label}
            <span
              aria-hidden
              className={cn("absolute inset-x-0 bottom-0 h-0.5 rounded-full", selected ? "bg-selection-line" : "bg-transparent")}
            />
          </button>
        );
      })}
    </div>
  );
}

function PinHeart({ goal, className }: { goal: StudyGoal; className?: string }) {
  const { state } = useStudy();
  const togglePin = usePinToggle();
  const pinned = isPinned(state, goal);
  return (
    <button
      type="button"
      aria-label={`${pinned ? "Unpin" : "Pin"} ${goal.title}`}
      aria-pressed={pinned}
      onClick={() => togglePin(goal)}
      className={cn("mx-press grid size-10 place-items-center rounded-full bg-card/85 text-foreground backdrop-blur", className)}
    >
      <Heart className={cn("size-5", pinned && "fill-current text-primary")} aria-hidden />
    </button>
  );
}

function ListingCard({ goal }: { goal: StudyGoal }) {
  const { state } = useStudy();
  const nav = useMobileNav();
  const week = goalWeek(state, goal.id);
  const open = () => nav.push("goal", { id: goal.id });
  return (
    <article aria-label={goal.title}>
      <div className="relative">
        <GoalFaces goal={goal} height={232} onOpen={open} />
        <PinHeart goal={goal} className="absolute right-3 top-3" />
      </div>
      <button type="button" aria-label={`Open ${goal.title}`} onClick={open} className="mx-press mt-3 block w-full text-left">
        <span className="flex items-baseline justify-between gap-3">
          <span className="type-item truncate text-[17px]">{goal.title}</span>
          {week.planned > 0 ? (
            <span className="shrink-0 text-[14px] tabular-nums">
              {week.done} of {week.planned}
            </span>
          ) : null}
        </span>
        <span className="block text-[14px] text-muted-foreground">
          {getGoalCategoryLabel(goal.category, goal.category)} · {cadenceLabel(goal)}
        </span>
        <span className="block text-[14px] text-muted-foreground">{sessionsSince(state, goal)}</span>
      </button>
    </article>
  );
}

/** Swipe through a goal's faces: its cover, this week, and what comes next. */
function GoalFaces({ goal, height, onOpen }: { goal: StudyGoal; height: number; onOpen?: () => void }) {
  const { state } = useStudy();
  const pager = useRef<HTMLDivElement>(null);
  const [face, setFace] = useState(0);
  const Icon = goalIcon(goal);
  const week = goalWeek(state, goal.id);
  const next = goalNext(state, goal.id);
  const milestone = goal.milestones.find((item) => !item.done);

  const show = (index: number) => {
    setFace(index);
    const element = pager.current;
    element?.scrollTo?.({ left: index * element.clientWidth, behavior: "smooth" });
  };

  const faces = [
    <div key="cover" className="grid h-full place-items-center">
      <Icon className="size-20" strokeWidth={1.3} aria-hidden />
    </div>,
    <div key="week" className="flex h-full flex-col justify-end gap-2 p-5 pb-9">
      <span className="text-[13px] font-semibold uppercase tracking-wide opacity-80">This week</span>
      <span className="type-title text-[40px] leading-none tabular-nums">
        {week.done} of {week.planned}
      </span>
      <Pips done={week.done} total={week.planned} size={10} color="currentColor" />
    </div>,
    <div key="next" className="flex h-full flex-col justify-end gap-1 p-5 pb-9">
      <span className="text-[13px] font-semibold uppercase tracking-wide opacity-80">
        {milestone ? "Next milestone" : "Next session"}
      </span>
      <span className="type-heading text-[26px] leading-tight">
        {milestone ? milestone.label : next ? `${dayLabel(next.date)} · ${formatTime(next.time)}` : "Nothing left this week"}
      </span>
      {milestone ? <span className="text-[14px] opacity-80">{formatDate(milestone.date, "MMM d")}</span> : null}
    </div>,
  ];

  return (
    <div className="relative overflow-hidden rounded-[22px]" style={categoryTile(goal.category)}>
      <div
        ref={pager}
        onScroll={(event) =>
          setFace(Math.round(event.currentTarget.scrollLeft / Math.max(1, event.currentTarget.clientWidth)))
        }
        className="flex snap-x snap-mandatory overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        style={{ height }}
      >
        {faces.map((content, index) => (
          <div
            key={FACES[index]}
            aria-hidden={index !== face}
            onClick={onOpen}
            className={cn("h-full w-full shrink-0 snap-center", onOpen && "cursor-pointer")}
          >
            {content}
          </div>
        ))}
      </div>
      <div className="absolute inset-x-0 bottom-2 flex justify-center">
        {FACES.map((name, index) => (
          <button
            key={name}
            type="button"
            aria-label={`Show ${name.toLowerCase()}`}
            aria-pressed={index === face}
            onClick={() => show(index)}
            className="grid size-6 place-items-center"
          >
            <span
              aria-hidden
              className={cn("size-1.5 rounded-full bg-current transition-opacity", index === face ? "opacity-100" : "opacity-40")}
            />
          </button>
        ))}
      </div>
    </div>
  );
}

/** A goal's listing page: swipe its faces, read the details, and complete the next session from the bar. */
export function ItineraryGoalScreen({ goalId }: { goalId: string }) {
  const { state } = useStudy();
  const goal = goalById(goalId);
  const week = goalWeek(state, goalId);
  const next = goalNext(state, goalId);

  return (
    <Screen
      title={goal.title}
      trailing={
        <>
          <PinHeart goal={goal} className="bg-transparent backdrop-blur-none" />
          <CoachButton question={`How is ${goal.title} going?`} />
        </>
      }
      footer={
        <BottomBar
          title={next ? `${dayLabel(next.date)} · ${formatTime(next.time)}` : "All done this week"}
          detail={next ? "Next session" : `${week.done} of ${week.planned} this week`}
        >
          {next ? <HoldComplete session={next} size="lg" /> : null}
        </BottomBar>
      }
    >
      <div className="px-4">
        <GoalFaces goal={goal} height={260} />
      </div>
      <div className="px-4 pt-4">
        <h3 className="type-title text-[28px] leading-tight">{goal.title}</h3>
        <p className="text-[15px] text-muted-foreground">
          {getGoalCategoryLabel(goal.category, goal.category)} · {cadenceLabel(goal)} · {sessionsSince(state, goal)}
        </p>
      </div>
      {week.sessions.length > 0 ? (
        <Section title="This week">
          <WeekStops sessions={week.sessions} />
        </Section>
      ) : null}
      {goal.milestones.length > 0 ? (
        <Section title="Milestones">
          <ListGroup>
            {goal.milestones.map((milestone) => (
              <ListRow
                key={milestone.id}
                leading={
                  milestone.done ? (
                    <Check className="size-5" style={{ color: categoryInk(goal.category) }} aria-hidden />
                  ) : (
                    <Flag className="size-5 text-muted-foreground" aria-hidden />
                  )
                }
                title={milestone.label}
                subtitle={`${formatDate(milestone.date, "MMM d")}${milestone.done ? " · reached" : ""}`}
                chevron={false}
              />
            ))}
          </ListGroup>
        </Section>
      ) : null}
      <Section title="About">
        <p className="px-4 text-[15px] leading-relaxed">{goal.note}</p>
      </Section>
      <Section title="The plan">
        <GoalPlanList goal={goal} />
      </Section>
    </Screen>
  );
}
