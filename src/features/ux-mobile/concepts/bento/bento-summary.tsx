"use client";

import { useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, EyeOff, Flame, Minus, Plus, Sparkles, Sunrise, Trophy } from "lucide-react";
import { cn } from "@/lib/utils";
import { ProfileButton, sessionTiming } from "@/features/ux-mobile/kit/blocks";
import { Bars, Ring } from "@/features/ux-mobile/kit/charts";
import { categoryInk } from "@/features/ux-mobile/kit/color";
import { useMobileNav } from "@/features/ux-mobile/kit/nav-context";
import {
  Avatar,
  CategoryDot,
  GoalGlyph,
  HoldComplete,
  IconButton,
  ListGroup,
  ListRow,
  ProgressBar,
  Section,
  Tile,
} from "@/features/ux-mobile/kit/primitives";
import { Screen } from "@/features/ux-mobile/kit/screen";
import { dayLabel, formatDate, formatTime } from "@/features/ux-mobile/format";
import {
  CHECK_IN_RANGE,
  dayTotals,
  levelProgress,
  nextSession,
  records,
  slippedSessions,
  STUDY_PARTNER,
  todayProgress,
  todaySessions,
  WEEKDAY_LETTER,
  weekProgress,
} from "@/features/ux-mobile/model";
import { useStudy } from "@/features/ux-mobile/study-state";

type TileId = "today" | "next" | "week" | "review" | "coach" | "maya" | "checkin" | "level" | "streak";

const TILE_NAMES: Record<TileId, string> = {
  today: "Today",
  next: "Next up",
  week: "This week",
  review: "Review",
  coach: "Coach",
  maya: STUDY_PARTNER.name,
  checkin: "Check-in",
  level: "Level",
  streak: "Streak",
};

const TILE_HINTS: Record<TileId, string> = {
  today: "Today's ring and what's left",
  next: "The next session, with the hold control",
  week: "This week, day by day",
  review: "Sessions that slipped",
  coach: "A question for the coach",
  maya: `${STUDY_PARTNER.name}'s week`,
  checkin: "Replay today's check-in",
  level: "Level and XP",
  streak: "Days in a row",
};

const TILE_SPAN: Partial<Record<TileId, string>> = {
  today: "col-span-2 row-span-2",
  next: "col-span-2",
  week: "col-span-2",
};

const DEFAULT_TILES: TileId[] = ["today", "next", "week", "review", "coach", "maya", "checkin"];
const ALL_TILES: TileId[] = [...DEFAULT_TILES, "level", "streak"];

const COACH_QUESTION = "Where should Strength go this week?";

/** A summary of tiles, each a different kind of thing, each opening its own detail. */
export function BentoSummary() {
  const nav = useMobileNav();
  const [tiles, setTiles] = useState<TileId[]>(DEFAULT_TILES);
  const [editing, setEditing] = useState(false);
  const hidden = ALL_TILES.filter((id) => !tiles.includes(id));

  const move = (id: TileId, by: -1 | 1) => {
    const index = tiles.indexOf(id);
    const next = [...tiles];
    [next[index], next[index + by]] = [next[index + by], next[index]];
    setTiles(next);
  };
  const hide = (id: TileId) => {
    const before = tiles;
    setTiles(tiles.filter((tile) => tile !== id));
    nav.toast(`${TILE_NAMES[id]} hidden`, () => setTiles(before));
  };
  const arrange = (id: TileId) => {
    const index = tiles.indexOf(id);
    nav.showMenu({
      title: TILE_NAMES[id],
      items: [
        ...(index > 0 ? [{ label: "Move up", icon: ArrowUp, onSelect: () => move(id, -1) }] : []),
        ...(index < tiles.length - 1 ? [{ label: "Move down", icon: ArrowDown, onSelect: () => move(id, 1) }] : []),
        { label: "Hide", icon: EyeOff, destructive: true, onSelect: () => hide(id) },
      ],
    });
  };

  return (
    <Screen
      title="Summary"
      large
      trailing={
        <>
          <button
            type="button"
            onClick={() => setEditing(!editing)}
            className="mx-press h-11 px-2 text-[17px] font-semibold text-primary"
          >
            {editing ? "Done" : "Edit"}
          </button>
          {editing ? null : <ProfileButton />}
        </>
      }
    >
      <div role="group" aria-label="Summary tiles" className="mx-4 mt-2 grid grid-flow-row-dense auto-rows-[136px] grid-cols-2 gap-3">
        {tiles.map((id, index) => (
          <BentoCell
            key={id}
            id={id}
            index={index}
            editing={editing}
            onArrange={() => arrange(id)}
            onRemove={() => hide(id)}
          />
        ))}
      </div>
      {editing ? (
        <Section title="Add tiles">
          {hidden.length > 0 ? (
            <ListGroup>
              {hidden.map((id) => (
                <ListRow
                  key={id}
                  title={TILE_NAMES[id]}
                  subtitle={TILE_HINTS[id]}
                  chevron={false}
                  trailing={
                    <IconButton
                      label={`Add ${TILE_NAMES[id]}`}
                      variant="tinted"
                      className="size-9"
                      onClick={() => setTiles([...tiles, id])}
                    >
                      <Plus className="size-4" />
                    </IconButton>
                  }
                />
              ))}
            </ListGroup>
          ) : (
            <p className="px-4 text-[15px] text-muted-foreground">Every tile is on your summary.</p>
          )}
        </Section>
      ) : (
        <p className="mt-5 px-4 text-center text-[13px] text-muted-foreground">Hold a tile to move or hide it.</p>
      )}
    </Screen>
  );
}

function BentoCell({
  id,
  index,
  editing,
  onArrange,
  onRemove,
}: {
  id: TileId;
  index: number;
  editing: boolean;
  onArrange: () => void;
  onRemove: () => void;
}) {
  const tile = useTileSpec(id);
  return (
    <div
      className={cn("relative", TILE_SPAN[id], editing && "mx-jiggle")}
      style={editing ? { animationDelay: `${-(index % 3) * 0.11}s` } : undefined}
    >
      <div inert={editing} className="h-full">
        <Tile label={tile.label} onPress={tile.onPress} onLongPress={onArrange} className="h-full bg-card p-4">
          {tile.body}
        </Tile>
      </div>
      {editing ? (
        <button
          type="button"
          aria-label={`Remove ${TILE_NAMES[id]}`}
          onClick={onRemove}
          className="mx-press absolute -left-1.5 -top-1.5 z-10 grid size-7 place-items-center rounded-full bg-foreground text-background"
        >
          <Minus className="size-4" aria-hidden />
        </button>
      ) : null}
    </div>
  );
}

function Heading({ icon, children }: { icon?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex items-center gap-1.5 text-[15px] font-semibold">
      {icon}
      {children}
    </div>
  );
}

function useTileSpec(id: TileId): { label: string; onPress: () => void; body: ReactNode } {
  const { state, dispatch } = useStudy();
  const nav = useMobileNav();

  switch (id) {
    case "today": {
      const today = todayProgress(state);
      const left = todaySessions(state).filter((session) => !session.done && session.status !== "missed");
      return {
        label: `Today: ${today.done} of ${today.planned} done`,
        onPress: () => nav.push("today"),
        body: (
          <div className="flex h-full flex-col">
            <Heading>Today</Heading>
            <div className="flex flex-1 items-center gap-5">
              <Ring value={today.done} target={today.planned} size={136} stroke={14} label={`${today.done} of ${today.planned} today`}>
                <span className="type-stat text-[32px] leading-none tabular-nums">{today.done}</span>
                <span className="text-[13px] text-muted-foreground">of {today.planned}</span>
              </Ring>
              <div className="min-w-0 flex-1">
                <div className="text-[13px] text-muted-foreground">{left.length === 0 ? "All done" : `${left.length} left`}</div>
                <ul className="mt-1.5 space-y-2">
                  {left.slice(0, 3).map((session) => (
                    <li key={session.id} className="flex items-center gap-2 text-[14px]">
                      <CategoryDot category={session.goal.category} />
                      <span className="truncate">{session.goal.title}</span>
                      <span className="ml-auto shrink-0 text-[12px] text-muted-foreground">{formatTime(session.time)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        ),
      };
    }
    case "next": {
      const next = nextSession(state);
      if (!next) {
        return {
          label: "Next up: nothing left this week",
          onPress: () => nav.push("week"),
          body: (
            <div className="flex h-full flex-col justify-center">
              <Heading>Next up</Heading>
              <div className="text-[15px] text-muted-foreground">Nothing left this week.</div>
            </div>
          ),
        };
      }
      return {
        label: `Next up: ${next.goal.title}, ${sessionTiming(next)}`,
        onPress: () => nav.openSheet("session", { id: next.id }),
        body: (
          <div className="flex h-full items-center gap-3">
            <GoalGlyph goal={next.goal} size={48} />
            <div className="min-w-0 flex-1">
              <Heading>Next up</Heading>
              <div className="type-item truncate text-[18px]">{next.goal.title}</div>
              <div className="truncate text-[13px] text-muted-foreground">{sessionTiming(next)}</div>
            </div>
            <HoldComplete session={next} size="lg" />
          </div>
        ),
      };
    }
    case "week": {
      const week = weekProgress(state);
      return {
        label: `This week: ${week.done} of ${week.planned}`,
        onPress: () => nav.push("week"),
        body: (
          <div className="flex h-full gap-4">
            <div className="shrink-0">
              <Heading>This week</Heading>
              <div className="type-stat mt-1 text-[28px] leading-none tabular-nums">
                {week.done}
                <span className="text-[15px] text-muted-foreground"> of {week.planned}</span>
              </div>
            </div>
            <Bars
              data={dayTotals(state).map((day, index) => ({
                key: day.date,
                label: WEEKDAY_LETTER[index],
                value: day.done,
                target: day.planned,
              }))}
              height={60}
              className="min-w-0 flex-1 self-end"
            />
          </div>
        ),
      };
    }
    case "review": {
      const slipped = slippedSessions(state);
      const first = slipped[0];
      return {
        label: first ? `Review: ${slipped.length} to review` : "Review: all caught up",
        onPress: () => (first ? nav.openSheet("recovery") : nav.push("today")),
        body: (
          <div className="flex h-full flex-col justify-between">
            <span aria-hidden className={cn("size-3 rounded-full", first ? "bg-recover" : "bg-muted")} />
            <div>
              <div className="type-item text-[17px]">{first ? `${slipped.length} to review` : "All caught up"}</div>
              <div className="truncate text-[13px] text-muted-foreground">
                {first ? `${first.goal.title} · ${dayLabel(first.date)}` : "Nothing slipped"}
              </div>
            </div>
          </div>
        ),
      };
    }
    case "coach":
      return {
        label: "Ask coach",
        onPress: () => nav.openSheet("coach", { q: COACH_QUESTION }),
        body: (
          <div className="flex h-full flex-col justify-between">
            <Sparkles className="size-5" aria-hidden />
            <div>
              <div className="type-item text-[17px]">Coach</div>
              <div className="line-clamp-2 text-[13px] text-muted-foreground">{COACH_QUESTION}</div>
            </div>
          </div>
        ),
      };
    case "maya":
      return {
        label: `${STUDY_PARTNER.name}: ${STUDY_PARTNER.weekDone} of ${STUDY_PARTNER.weekPlanned} this week`,
        onPress: () => nav.push("person", { id: STUDY_PARTNER.id }),
        body: (
          <div className="flex h-full flex-col justify-between">
            <Ring
              value={STUDY_PARTNER.weekDone}
              target={STUDY_PARTNER.weekPlanned}
              size={56}
              stroke={6}
              color={categoryInk(STUDY_PARTNER.category)}
              label={`${STUDY_PARTNER.name}'s week`}
            >
              <Avatar initials={STUDY_PARTNER.initials} category={STUDY_PARTNER.category} size={36} />
            </Ring>
            <div>
              <div className="type-item text-[17px]">{STUDY_PARTNER.name}</div>
              <div className="text-[13px] text-muted-foreground">
                {STUDY_PARTNER.weekDone} of {STUDY_PARTNER.weekPlanned} this week
              </div>
            </div>
          </div>
        ),
      };
    case "checkin":
      return {
        label: "Daily check-in",
        onPress: () => {
          dispatch({ type: "check-in", value: "opened" });
          nav.openSheet("check-in");
        },
        body: (
          <div className="flex h-full flex-col justify-between">
            <Sunrise className="size-5" aria-hidden />
            <div>
              <div className="type-item text-[17px]">Check-in</div>
              <div className="text-[13px] text-muted-foreground">
                {formatDate(CHECK_IN_RANGE.from, "EEE")} and {formatDate(CHECK_IN_RANGE.to, "EEE")} recap
              </div>
            </div>
          </div>
        ),
      };
    case "level": {
      const level = levelProgress(state);
      return {
        label: `Level ${level.level}: ${level.value} of ${level.target} XP`,
        onPress: () => nav.selectTab("growth"),
        body: (
          <div className="flex h-full flex-col justify-between">
            <Trophy className="size-5" aria-hidden />
            <div>
              <div className="type-item text-[17px]">Level {level.level}</div>
              <ProgressBar value={level.value} target={level.target} label={`Level ${level.level} progress`} className="mt-2" />
            </div>
          </div>
        ),
      };
    }
    case "streak": {
      const days = records(state).currentStreakDays;
      return {
        label: `Streak: ${days} ${days === 1 ? "day" : "days"}`,
        onPress: () => nav.selectTab("growth"),
        body: (
          <div className="flex h-full flex-col justify-between">
            <Flame className="size-5" aria-hidden />
            <div>
              <div className="type-stat text-[26px] leading-none tabular-nums">{days}</div>
              <div className="text-[13px] text-muted-foreground">days in a row</div>
            </div>
          </div>
        ),
      };
    }
  }
}
