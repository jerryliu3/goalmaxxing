"use client";

import { useState } from "react";
import { RerouteChips, sessionTiming, UndoStaged } from "@/features/ux-mobile/kit/blocks";
import { categoryTile } from "@/features/ux-mobile/kit/color";
import { useMobileNav } from "@/features/ux-mobile/kit/nav-context";
import { goalIcon, HoldComplete, Section, Tile } from "@/features/ux-mobile/kit/primitives";
import { dayLabel, formatTime, relativeTime } from "@/features/ux-mobile/format";
import { EFFORT_LABEL, EFFORT_XP, goalWeek, type SessionView } from "@/features/ux-mobile/model";
import { STUDY_TODAY } from "@/features/ux-mobile/seed";
import { useStudy } from "@/features/ux-mobile/study-state";

export const PASS_FIELD = "text-[11px] font-semibold uppercase tracking-[0.08em]";
const FIELD_LABEL = `${PASS_FIELD} opacity-70`;

function PassIcon({ session, className }: { session: SessionView; className?: string }) {
  const Icon = goalIcon(session.goal);
  return <Icon className={className} aria-hidden />;
}

/** The next session as a boarding pass: tap it for details, hold the stub to check in. */
export function BoardingPass({ session }: { session: SessionView }) {
  const { state } = useStudy();
  const nav = useMobileNav();
  const week = goalWeek(state, session.goal.id);
  const [clock, meridiem] = formatTime(session.time).split(" ");
  const relative = session.date === STUDY_TODAY ? relativeTime(session.time) : null;
  const fields: [string, string][] = [
    ["Day", dayLabel(session.date)],
    ["Effort", EFFORT_LABEL[session.goal.effort]],
    ["This week", `${week.done} of ${week.planned}`],
    ["Earns", `${EFFORT_XP[session.goal.effort]} XP`],
  ];

  return (
    <section aria-label="Next up" className="mx-4 mt-2">
      <Tile
        label={`${session.goal.title} pass, ${sessionTiming(session)}`}
        onPress={() => nav.openSheet("session", { id: session.id })}
        className="rounded-[26px] shadow-[0_10px_30px_rgb(0_0_0/0.12)]"
        style={categoryTile(session.goal.category)}
      >
        <div className="px-5 pb-4 pt-5">
          <div className="flex items-center gap-3">
            <PassIcon session={session} className="size-7 shrink-0" />
            <div className="min-w-0 flex-1">
              <div className={FIELD_LABEL}>Next up</div>
              <div className="type-item truncate text-[19px]">{session.goal.title}</div>
            </div>
          </div>
          <div className="mt-5 flex items-end justify-between gap-3">
            <div>
              <div className={FIELD_LABEL}>Starts</div>
              <div className="type-stat text-[48px] leading-none tabular-nums">
                {clock}
                {meridiem ? <span className="ml-1 text-[20px]">{meridiem}</span> : null}
              </div>
            </div>
            {relative ? <div className="pb-1 text-[16px] font-semibold">{relative}</div> : null}
          </div>
          <dl className="mt-5 grid grid-cols-4 gap-2">
            {fields.map(([label, value]) => (
              <div key={label} className="min-w-0">
                <dt className={FIELD_LABEL}>{label}</dt>
                <dd className="truncate text-[14px] font-semibold">{value}</dd>
              </div>
            ))}
          </dl>
        </div>
        <div className="mx-perforation" aria-hidden />
        <div className="flex items-center justify-between gap-3 px-5 py-4">
          <div className="min-w-0">
            <div className="text-[16px] font-semibold">Hold to check in</div>
            <div className="text-[13px] opacity-70">Keep holding until the ring fills</div>
          </div>
          <HoldComplete session={session} size="lg" />
        </div>
      </Tile>
    </section>
  );
}

function MiniPass({ session }: { session: SessionView }) {
  const nav = useMobileNav();
  return (
    <Tile
      label={`${session.goal.title}, ${sessionTiming(session)}`}
      onPress={() => nav.openSheet("session", { id: session.id })}
      className="rounded-[20px] shadow-[0_4px_14px_rgb(0_0_0/0.1)]"
      style={categoryTile(session.goal.category)}
    >
      <div className="flex h-[68px] items-center gap-3 px-4">
        <PassIcon session={session} className="size-6 shrink-0" />
        <div className="min-w-0 flex-1">
          <div className="type-item truncate text-[16px]">{session.goal.title}</div>
          <div className="truncate text-[13px] opacity-75">{sessionTiming(session)}</div>
        </div>
        {session.live && session.status !== "missed" ? <HoldComplete session={session} size="sm" /> : null}
      </div>
    </Tile>
  );
}

const PEEK = 9;
const PASS_HEIGHT = 68;

/** Passes stacked like a notification group; tap the stack to fan it out. */
export function PassStack({ title, sessions }: { title: string; sessions: SessionView[] }) {
  const [open, setOpen] = useState(false);
  if (sessions.length === 0) return null;
  const peeks = Math.min(sessions.length - 1, 2);

  return (
    <Section title={title} action={open ? { label: "Show less", onPress: () => setOpen(false) } : undefined}>
      <div className="relative mx-4" style={{ paddingBottom: open ? 0 : peeks * PEEK }}>
        {sessions.map((session, index) => {
          const depth = Math.min(index, 2);
          return (
            <div
              key={session.id}
              inert={!open}
              className="relative origin-bottom transition-[margin,transform,opacity] duration-300 ease-out motion-reduce:transition-none"
              style={{
                zIndex: sessions.length - index,
                marginTop: index === 0 ? 0 : open ? 8 : -PASS_HEIGHT,
                transform: open ? "none" : `translateY(${depth * PEEK}px) scale(${1 - depth * 0.05})`,
                opacity: open || index < 3 ? 1 : 0,
              }}
            >
              <MiniPass session={session} />
            </div>
          );
        })}
        {open ? null : (
          <button
            type="button"
            aria-expanded={false}
            aria-label={`${title}: show ${sessions.length} ${sessions.length === 1 ? "pass" : "passes"}`}
            onClick={() => setOpen(true)}
            className="absolute inset-0 z-[20] rounded-[20px]"
          />
        )}
      </div>
    </Section>
  );
}

/** A slipped session waits as a rebook pass; picking a new time stages it for the Save bar. */
export function RebookPass({ session }: { session: SessionView }) {
  const [open, setOpen] = useState(false);
  return (
    <div
      role="group"
      aria-label={`Rebook ${session.goal.title}`}
      className="mx-4 mt-4 overflow-hidden rounded-[22px] border border-dashed border-border bg-card"
    >
      <div className="flex items-center gap-3 px-4 py-3.5">
        <span aria-hidden className="size-2.5 shrink-0 rounded-full bg-recover" />
        <div className="min-w-0 flex-1">
          <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">Rebook</div>
          <div className="type-item truncate text-[16px]">{session.goal.title}</div>
          <div className="truncate text-[13px] text-muted-foreground">{sessionTiming(session)}</div>
        </div>
        {session.draft ? (
          <UndoStaged session={session} className="shrink-0" />
        ) : (
          <button
            type="button"
            aria-expanded={open}
            onClick={() => setOpen(!open)}
            className="mx-press h-9 shrink-0 rounded-full border border-border px-3.5 text-[14px] font-semibold"
          >
            Rebook
          </button>
        )}
      </div>
      {open && !session.draft ? (
        <div className="pb-4">
          <p className="px-4 text-[14px]">Pick a new time. Nothing changes until you save.</p>
          <RerouteChips session={session} className="mt-2" />
        </div>
      ) : null}
    </div>
  );
}
