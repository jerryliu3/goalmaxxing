"use client";

import { useState } from "react";
import { Check, Layers, LayoutList } from "lucide-react";
import { cn } from "@/lib/utils";
import { categoryTile } from "@/features/ux-mobile/kit/color";
import { ProfileButton, ReviewRow, SessionRow, sessionTiming, UndoStaged } from "@/features/ux-mobile/kit/blocks";
import { Pips } from "@/features/ux-mobile/kit/charts";
import { useMobileNav } from "@/features/ux-mobile/kit/nav-context";
import {
  goalIcon,
  HoldComplete,
  IconButton,
  ListGroup,
  ListRow,
  PrimaryButton,
  Section,
  Stat,
  Tile,
} from "@/features/ux-mobile/kit/primitives";
import { Screen } from "@/features/ux-mobile/kit/screen";
import { dayLabel, formatTime, shiftDate, toMinutes, WEEK_DATES } from "@/features/ux-mobile/format";
import {
  EFFORT_LABEL,
  goalLifetime,
  goalWeek,
  nextSession,
  weekSessions,
  type SessionView,
} from "@/features/ux-mobile/model";
import { STUDY_NOW, STUDY_TODAY } from "@/features/ux-mobile/seed";
import { useStudy } from "@/features/ux-mobile/study-state";
import { BottomBar, WeekStops } from "@/features/ux-mobile/concepts/itinerary/itinerary-parts";
import { PlanPill } from "@/features/ux-mobile/concepts/itinerary/itinerary-plan";

const SOON_MINUTES = 60;

function stops(sessions: SessionView[], heroId: string | null) {
  const ahead = sessions.filter((session) => session.id !== heroId && session.draft !== "let-go");
  const tomorrow = shiftDate(STUDY_TODAY, 1);
  const weekend = WEEK_DATES.slice(5);
  return [
    { title: "Today", sessions: ahead.filter((session) => session.date === STUDY_TODAY) },
    { title: "Tomorrow", sessions: ahead.filter((session) => session.date === tomorrow) },
    {
      title: "This weekend",
      sessions: ahead.filter((session) => weekend.includes(session.date) && session.date !== tomorrow),
    },
  ].filter((group) => group.sessions.length > 0);
}

/** Your week as a trip: what's happening now on top, then each stop in order. */
export function ItineraryAgenda() {
  const { state } = useStudy();
  const nav = useMobileNav();
  const [compact, setCompact] = useState(false);
  const hero = nextSession(state);
  const open = (session: SessionView) => nav.push("session", { id: session.id });

  return (
    <Screen
      title="Agenda"
      large
      trailing={
        <>
          <IconButton
            label="Compact view"
            aria-pressed={compact}
            onClick={() => setCompact(!compact)}
          >
            {compact ? <Layers className="size-[22px]" /> : <LayoutList className="size-[22px]" />}
          </IconButton>
          <ProfileButton />
        </>
      }
    >
      <div className="pt-3">
        <PlanPill />
      </div>
      {hero ? <HappeningNow session={hero} onOpen={() => open(hero)} /> : null}
      <ListGroup className="mt-4 empty:hidden">
        <ReviewRow />
      </ListGroup>
      {stops(weekSessions(state), hero?.id ?? null).map((group) => (
        <Section key={group.title} title={group.title}>
          {compact ? (
            <ListGroup>
              {group.sessions.map((session) => (
                <SessionRow key={session.id} session={session} onPress={() => open(session)} />
              ))}
            </ListGroup>
          ) : (
            <div className="space-y-3 px-4">
              {group.sessions.map((session) => (
                <StopCard key={session.id} session={session} onOpen={() => open(session)} />
              ))}
            </div>
          )}
        </Section>
      ))}
    </Screen>
  );
}

function HappeningNow({ session, onOpen }: { session: SessionView; onOpen: () => void }) {
  const Icon = goalIcon(session.goal);
  const soon =
    session.date === STUDY_TODAY &&
    session.time !== null &&
    toMinutes(session.time) - toMinutes(STUDY_NOW) <= SOON_MINUTES;
  const label = soon ? "Happening now" : "Up next";
  return (
    <section aria-label={label} className="mx-4 mt-4 overflow-hidden rounded-[26px] bg-card">
      <button type="button" onClick={onOpen} className="mx-press block w-full text-left">
        <span className="relative grid h-[148px] place-items-center" style={categoryTile(session.goal.category)}>
          <Icon className="size-16" strokeWidth={1.5} aria-hidden />
          <span className="absolute left-3 top-3 rounded-full bg-card px-2.5 py-1 text-[12px] font-semibold text-foreground">
            {label}
          </span>
        </span>
        <span className="block px-4 pt-3">
          <span className="type-heading block text-[22px] leading-tight">{session.goal.title}</span>
          <span className="block text-[14px] text-muted-foreground">{sessionTiming(session)}</span>
        </span>
      </button>
      <div className="flex items-center gap-3 px-4 pb-4 pt-3">
        <p className="min-w-0 flex-1 text-[14px] text-muted-foreground">{session.goal.note}</p>
        <span className="flex shrink-0 flex-col items-center gap-1">
          <HoldComplete session={session} size="lg" />
          <span className="text-[11px] text-muted-foreground">Hold to check in</span>
        </span>
      </div>
    </section>
  );
}

function StopCard({ session, onOpen }: { session: SessionView; onOpen: () => void }) {
  const Icon = goalIcon(session.goal);
  return (
    <Tile label={`${session.goal.title} · ${sessionTiming(session)}`} onPress={onOpen} className="bg-card">
      <div className="flex gap-3 p-3">
        <span className="grid h-[84px] w-[76px] shrink-0 place-items-center rounded-[16px]" style={categoryTile(session.goal.category)}>
          <Icon className="size-8" strokeWidth={1.6} aria-hidden />
        </span>
        <span className="min-w-0 flex-1 py-0.5">
          <span className="block text-[13px] font-semibold text-muted-foreground">
            {session.date === STUDY_TODAY ? formatTime(session.time) : `${dayLabel(session.date)} · ${formatTime(session.time)}`}
          </span>
          <span className={cn("type-item block truncate text-[17px]", session.done && "text-muted-foreground")}>
            {session.goal.title}
          </span>
          <span className="line-clamp-2 text-[13px] text-muted-foreground">{session.goal.note}</span>
        </span>
        {session.done ? (
          <span className="mt-0.5 inline-flex h-6 shrink-0 items-center gap-1 rounded-full bg-muted px-2 text-[12px] font-semibold">
            <Check className="size-3.5" aria-hidden />
            Done
          </span>
        ) : session.draft ? (
          <span className="mt-0.5 inline-flex h-6 shrink-0 items-center rounded-full bg-recover/15 px-2 text-[12px] font-semibold">
            Not saved
          </span>
        ) : null}
      </div>
    </Tile>
  );
}

/** A stop's detail page: everything about it, with the one action pinned to the bottom bar. */
export function ItinerarySessionScreen({ id }: { id: string }) {
  const { state } = useStudy();
  const nav = useMobileNav();
  const session = weekSessions(state).find((item) => item.id === id);
  if (!session) {
    return (
      <Screen title="Session">
        <p className="px-4 pt-2 text-[15px] text-muted-foreground">This session was let go.</p>
      </Screen>
    );
  }
  const goal = session.goal;
  const Icon = goalIcon(goal);
  const week = goalWeek(state, goal.id);

  return (
    <Screen title={goal.title} footer={<StopBar session={session} />}>
      <div className="mx-4 mt-1 grid h-[200px] place-items-center rounded-[26px]" style={categoryTile(goal.category)}>
        <Icon className="size-20" strokeWidth={1.4} aria-hidden />
      </div>
      <div className="px-4 pt-4">
        <h3 className="type-title text-[28px] leading-tight">{goal.title}</h3>
        <p className="text-[15px] text-muted-foreground">{sessionTiming(session)}</p>
      </div>
      <div className="mx-4 mt-4 grid grid-cols-3 rounded-[20px] border border-border py-3 text-center [&>*+*]:border-l [&>*+*]:border-border">
        <Stat label="Effort" value={EFFORT_LABEL[goal.effort]} />
        <Stat label="This week" value={`${week.done} of ${week.planned}`} />
        <Stat label="All time" value={goalLifetime(state, goal.id)} />
      </div>
      <Section title="Before you start">
        <p className="px-4 text-[15px] leading-relaxed">{goal.note}</p>
      </Section>
      <Section title="This week">
        <div className="mb-2 px-4">
          <Pips done={week.done} total={week.planned} size={10} />
        </div>
        <WeekStops sessions={week.sessions} currentId={session.id} />
      </Section>
      {goal.reward ? (
        <Section title="Reward">
          <p className="px-4 text-[15px]">{goal.reward}</p>
        </Section>
      ) : null}
      <ListGroup className="mt-7">
        <ListRow title={`Open ${goal.title}`} onPress={() => nav.push("goal", { id: goal.id })} />
      </ListGroup>
    </Screen>
  );
}

function StopBar({ session }: { session: SessionView }) {
  const nav = useMobileNav();
  const missed = session.status === "missed";
  return (
    <BottomBar
      title={session.done ? "Checked in" : missed ? "Missed" : formatTime(session.time)}
      detail={session.draft ? sessionTiming(session) : dayLabel(session.date)}
    >
      {session.draft ? (
        <UndoStaged session={session} />
      ) : missed ? (
        <PrimaryButton className="h-12 w-auto px-6" onClick={() => nav.openSheet("recovery")}>
          Review
        </PrimaryButton>
      ) : (
        <HoldComplete session={session} size="lg" />
      )}
    </BottomBar>
  );
}
