"use client";

import type { GoalCategoryKey } from "@cadence/shared/brand";
import { cn } from "@/lib/utils";
import { CanvasRoot, CanvasSheet, SheetSection } from "@/features/ux-mobile/concepts/terrain/terrain-shell";
import { ChallengeList, SeasonList } from "@/features/ux-mobile/kit/blocks";
import { categoryInk } from "@/features/ux-mobile/kit/color";
import { useMobileNav } from "@/features/ux-mobile/kit/nav-context";
import { Avatar, ProgressBar } from "@/features/ux-mobile/kit/primitives";
import { formatDate, WEEK_DATES } from "@/features/ux-mobile/format";
import { challenges, dailyCounts, teamProgress, WEEKDAY_LETTER, weekProgress } from "@/features/ux-mobile/model";
import { STUDY_PEOPLE, STUDY_TEAM, STUDY_TODAY, STUDY_USER } from "@/features/ux-mobile/seed";
import { useStudy } from "@/features/ux-mobile/study-state";

interface BoardRow {
  id: string;
  name: string;
  initials: string;
  category?: GoalCategoryKey;
  days: boolean[];
  done: number;
  planned: number;
}

export function TerrainCommunity() {
  const { state } = useStudy();
  const nav = useMobileNav();
  const team = teamProgress(state);
  const list = challenges(state);
  const joined = list.filter((challenge) => challenge.joined).length;
  const counts = dailyCounts(state);
  const rows: BoardRow[] = [
    {
      id: "you",
      name: "You",
      initials: STUDY_USER.initials,
      days: WEEK_DATES.map((date) => (counts.get(date) ?? 0) > 0),
      done: team.you,
      planned: weekProgress(state).planned,
    },
    ...STUDY_PEOPLE.map((person) => ({
      id: person.id,
      name: person.name,
      initials: person.initials,
      category: person.category,
      days: person.activeDays,
      done: person.weekDone,
      planned: person.weekPlanned,
    })),
  ];
  const ending = [...list].sort((left, right) => left.daysLeft - right.daysLeft)[0];

  return (
    <CanvasRoot
      title="Community"
      sheet={
        <CanvasSheet
          title={`Challenges · ${joined} joined`}
          subtitle={ending ? `${ending.title} ends in ${ending.daysLeft} ${ending.daysLeft === 1 ? "day" : "days"}` : undefined}
        >
          <div className="-mx-5">
            <ChallengeList />
          </div>
          <SheetSection title="Leaderboard">
            <div className="-mx-5">
              <SeasonList limit={5} />
            </div>
            <button
              type="button"
              onClick={() => nav.push("leaderboard")}
              className="mx-press mt-3 h-11 w-full rounded-full bg-muted text-[15px] font-medium"
            >
              See all
            </button>
          </SheetSection>
        </CanvasSheet>
      }
    >
      <div className="px-4">
        <div className="flex items-baseline justify-between gap-3">
          <span className="type-item text-[17px]">{STUDY_TEAM.name}</span>
          <span className="text-[14px] tabular-nums text-muted-foreground">
            {team.total} of {team.target} this week
          </span>
        </div>
        <ProgressBar value={team.total} target={team.target} label={`${STUDY_TEAM.name} this week`} className="mt-2" />
      </div>

      <div className="mx-3 mt-4 rounded-[22px] bg-card p-3" role="table" aria-label="Crew week">
        <div role="row" className="flex items-center gap-2 pb-2">
          <span role="columnheader" className="w-[92px] shrink-0 text-[12px] text-muted-foreground">
            Member
          </span>
          {WEEK_DATES.map((date, index) => (
            <span
              key={date}
              role="columnheader"
              aria-label={formatDate(date, "EEEE")}
              className={cn(
                "flex-1 text-center text-[12px] text-muted-foreground",
                date === STUDY_TODAY && "font-semibold text-foreground"
              )}
            >
              {WEEKDAY_LETTER[index]}
            </span>
          ))}
        </div>
        {rows.map((row) => (
          <BoardLine key={row.id} row={row} onOpen={row.id === "you" ? undefined : () => nav.push("person", { id: row.id })} />
        ))}
      </div>
    </CanvasRoot>
  );
}

function BoardLine({ row, onOpen }: { row: BoardRow; onOpen?: () => void }) {
  const ink = row.category ? categoryInk(row.category) : "var(--primary)";
  const name = (
    <>
      <Avatar initials={row.initials} category={row.category} size={28} />
      <span className="min-w-0">
        <span className="block truncate text-[14px] font-semibold">{row.name}</span>
        <span className="block text-[11px] tabular-nums text-muted-foreground">
          {row.done} of {row.planned}
        </span>
      </span>
    </>
  );
  return (
    <div role="row" className="flex items-center gap-2 border-t border-border py-2">
      <span role="rowheader" className="w-[92px] shrink-0">
        {onOpen ? (
          <button type="button" onClick={onOpen} aria-label={row.name} className="mx-press flex items-center gap-2 text-left">
            {name}
          </button>
        ) : (
          <span className="flex items-center gap-2">{name}</span>
        )}
      </span>
      {row.days.map((active, index) => (
        <span key={index} role="cell" aria-label={active ? "Active" : "Rest"} className="flex flex-1 justify-center">
          <span
            className={cn("size-5 rounded-[6px]", !active && "bg-muted")}
            style={active ? { backgroundColor: ink } : undefined}
          />
        </span>
      ))}
    </div>
  );
}
