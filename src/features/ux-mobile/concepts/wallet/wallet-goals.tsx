"use client";

import { useRef, useState } from "react";
import { Check, Layers, LayoutList } from "lucide-react";
import { cn } from "@/lib/utils";
import { CoachButton, GoalPlanList, ProfileButton, SessionRow } from "@/features/ux-mobile/kit/blocks";
import { Pips } from "@/features/ux-mobile/kit/charts";
import { categoryTile } from "@/features/ux-mobile/kit/color";
import { useMobileNav } from "@/features/ux-mobile/kit/nav-context";
import { GoalGlyph, goalIcon, IconButton, ListGroup, ListRow, Section } from "@/features/ux-mobile/kit/primitives";
import { Screen } from "@/features/ux-mobile/kit/screen";
import { formatDate, formatTime, placementLabel } from "@/features/ux-mobile/format";
import { cadenceLabel, goalById, goalHistory, goalNext, goalStreakWeeks, goalWeek } from "@/features/ux-mobile/model";
import { STUDY_GOALS, type StudyGoal } from "@/features/ux-mobile/seed";
import { useStudy } from "@/features/ux-mobile/study-state";
import { PASS_FIELD } from "@/features/ux-mobile/concepts/wallet/wallet-passes";

const CARD_HEIGHT = 200;
const CARD_PEEK = 64;

function weekText(week: { done: number; planned: number }) {
  return week.planned > 0 ? `${week.done} of ${week.planned} this week` : "nothing this week";
}

/** A goal card's face: the strip on top stays readable when the card is stacked. */
function GoalCard({ goal, expanded, onPress }: { goal: StudyGoal; expanded?: boolean; onPress?: () => void }) {
  const { state } = useStudy();
  const week = goalWeek(state, goal.id);
  const next = goalNext(state, goal.id);
  const streak = goalStreakWeeks(state, goal);
  const Icon = goalIcon(goal);
  const nextText = next ? placementLabel(next) : week.planned > 0 ? "Done for the week" : "Not this week";
  return (
    <div
      className="relative overflow-hidden rounded-[22px] shadow-[0_-2px_14px_rgb(0_0_0/0.1)]"
      style={{ height: CARD_HEIGHT, ...categoryTile(goal.category) }}
    >
      {onPress ? (
        <button
          type="button"
          aria-label={`${goal.title}: ${weekText(week)}`}
          aria-expanded={expanded}
          onClick={onPress}
          className="absolute inset-0"
        />
      ) : null}
      <div className="pointer-events-none relative flex h-full flex-col px-4 pb-4 pt-3.5">
        <div className="flex h-9 items-center gap-2.5">
          <Icon className="size-5 shrink-0" aria-hidden />
          <span className="type-item min-w-0 flex-1 truncate text-[17px]">{goal.title}</span>
          {week.planned > 0 ? (
            <span className="text-[15px] font-semibold tabular-nums">
              {week.done}/{week.planned}
            </span>
          ) : null}
        </div>
        <div className="mt-auto">
          <div className={cn(PASS_FIELD, "opacity-70")}>Next</div>
          <div className="text-[17px] font-semibold">{nextText}</div>
          <div className="mt-3 flex items-center justify-between gap-3">
            <Pips done={week.done} total={week.planned} size={9} color="currentColor" />
            <span className="truncate text-[13px] opacity-75">
              {cadenceLabel(goal)}
              {streak > 1 ? ` · ${streak} weeks on cadence` : ""}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

/** The back of a card: this week, the latest sessions, and the plan. */
function GoalBack({ goal }: { goal: StudyGoal }) {
  const { state } = useStudy();
  const week = goalWeek(state, goal.id);
  const history = goalHistory(state, goal.id);
  return (
    <>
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
      <Section title="Recent">
        {history.length > 0 ? (
          <ListGroup>
            {history.map((session) => (
              <ListRow
                key={session.id}
                leading={<Check className="size-5 text-muted-foreground" aria-hidden />}
                title={formatDate(session.date, "EEEE, MMM d")}
                subtitle={formatTime(session.time)}
                chevron={false}
              />
            ))}
          </ListGroup>
        ) : (
          <p className="px-4 text-[15px] text-muted-foreground">No sessions yet.</p>
        )}
      </Section>
      <Section title="The plan">
        <GoalPlanList goal={goal} />
      </Section>
    </>
  );
}

/** The cards that tucked away, as a pile at the bottom; tap it to spread the stack again. */
function TuckedPile({ frontId, onPress }: { frontId: string; onPress: () => void }) {
  const pile = STUDY_GOALS.filter((goal) => goal.id !== frontId).slice(0, 4);
  return (
    <button
      type="button"
      aria-label={`Show all ${STUDY_GOALS.length} cards`}
      onClick={onPress}
      className="mx-press relative block h-[34px] w-full"
    >
      {pile.map((goal, index) => (
        <span
          key={goal.id}
          aria-hidden
          className="absolute h-[22px] rounded-t-[16px] shadow-[0_-2px_8px_rgb(0_0_0/0.08)]"
          style={{ top: index * 4, insetInline: (pile.length - 1 - index) * 8, ...categoryTile(goal.category) }}
        />
      ))}
    </button>
  );
}

function CardStack({ selected, onSelect }: { selected: string | null; onSelect: (id: string | null) => void }) {
  const list = useRef<HTMLOListElement>(null);
  const height = selected ? CARD_HEIGHT : (STUDY_GOALS.length - 1) * CARD_PEEK + CARD_HEIGHT;
  const select = (id: string | null) => {
    onSelect(id);
    if (id) list.current?.closest(".mx-scroll")?.scrollTo?.({ top: 0, behavior: "smooth" });
  };
  return (
    <ol
      ref={list}
      aria-label="Goal cards"
      className="relative mx-4 mt-2 transition-[height] duration-500 motion-reduce:transition-none"
      style={{ height }}
    >
      {STUDY_GOALS.map((goal, index) => {
        const front = goal.id === selected;
        const tucked = selected !== null && !front;
        const offset = selected === null ? index * CARD_PEEK : front ? 0 : height + 48;
        return (
          <li
            key={goal.id}
            inert={tucked}
            className={cn(
              "absolute inset-x-0 top-0 transition-[transform,opacity] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none",
              tucked && "pointer-events-none opacity-0"
            )}
            style={{ transform: `translateY(${offset}px)`, zIndex: index }}
          >
            <GoalCard goal={goal} expanded={front} onPress={() => select(front ? null : goal.id)} />
          </li>
        );
      })}
    </ol>
  );
}

function GoalRows() {
  const { state } = useStudy();
  const nav = useMobileNav();
  return (
    <ListGroup className="mt-2">
      {STUDY_GOALS.map((goal) => {
        const week = goalWeek(state, goal.id);
        return (
          <ListRow
            key={goal.id}
            leading={<GoalGlyph goal={goal} size={36} />}
            title={goal.title}
            subtitle={`${cadenceLabel(goal)} · ${weekText(week)}`}
            onPress={() => nav.push("goal", { id: goal.id })}
          />
        );
      })}
    </ListGroup>
  );
}

/** Goals as a wallet: tap a card and it comes forward with its back while the rest tuck below. */
export function WalletGoals() {
  const [selected, setSelected] = useState<string | null>(null);
  const [rows, setRows] = useState(false);
  const front = !rows && selected ? goalById(selected) : null;

  return (
    <Screen
      title="Goals"
      large
      trailing={
        <>
          <IconButton
            label="List view"
            aria-pressed={rows}
            onClick={() => {
              setRows(!rows);
              setSelected(null);
            }}
          >
            {rows ? <Layers className="size-[22px]" /> : <LayoutList className="size-[22px]" />}
          </IconButton>
          <ProfileButton />
        </>
      }
      footer={front ? <TuckedPile frontId={front.id} onPress={() => setSelected(null)} /> : undefined}
    >
      {rows ? <GoalRows /> : <CardStack selected={selected} onSelect={setSelected} />}
      {front ? <GoalBack goal={front} /> : null}
    </Screen>
  );
}

export function WalletGoalScreen({ goalId }: { goalId: string }) {
  const goal = goalById(goalId);
  return (
    <Screen title={goal.title} trailing={<CoachButton question={`How is ${goal.title} going?`} />}>
      <div className="mx-4 mt-2">
        <GoalCard goal={goal} />
      </div>
      <GoalBack goal={goal} />
    </Screen>
  );
}
