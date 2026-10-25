"use client";

import { useState, type ReactNode } from "react";
import { Check, CheckCheck, Flame, Target, Trophy, Zap } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatNumber, ProfileButton, SessionRow, sessionTiming } from "@/features/ux-mobile/kit/blocks";
import { categoryInk, categoryTile } from "@/features/ux-mobile/kit/color";
import { useMobileNav } from "@/features/ux-mobile/kit/nav-context";
import {
  Chip,
  ChipRow,
  GoalGlyph,
  goalIcon,
  HoldComplete,
  ListGroup,
  ProgressBar,
  SecondaryButton,
} from "@/features/ux-mobile/kit/primitives";
import { Screen } from "@/features/ux-mobile/kit/screen";
import { StreakWeeks } from "@/features/ux-mobile/concepts/path/path-growth";
import { formatDate, placementLabel, shiftDate } from "@/features/ux-mobile/format";
import {
  levelProgress,
  nextSession,
  records,
  recoveryOptions,
  todaySessions,
  weekProgress,
  weekSessions,
  type SessionView,
} from "@/features/ux-mobile/model";
import { STUDY_TODAY } from "@/features/ux-mobile/seed";
import { useStudy } from "@/features/ux-mobile/study-state";

/** The path winds: each node sits a little left or right of the last. */
const OFFSETS = [0, 56, 76, 56, 0, -56, -76, -56];
const TOMORROW = shiftDate(STUDY_TODAY, 1);

type PathItem =
  | { kind: "band"; key: string; title: string }
  | { kind: "earlier"; key: string; offset: number }
  | { kind: "session"; key: string; offset: number; session: SessionView };

/**
 * Mon–Wed collapse into one done node, slipped sessions branch off as
 * detours, then the bands ahead: today, tomorrow, the weekend.
 */
function pathItems(sessions: SessionView[]): PathItem[] {
  const ahead = sessions.filter((session) => session.date >= STUDY_TODAY);
  const bands = [
    { key: "today", title: `Today · ${formatDate(STUDY_TODAY, "EEEE")}`, sessions: ahead.filter((s) => s.date === STUDY_TODAY) },
    { key: "tomorrow", title: "Tomorrow", sessions: ahead.filter((s) => s.date === TOMORROW) },
    { key: "weekend", title: "Weekend", sessions: ahead.filter((s) => s.date > TOMORROW) },
  ].filter((band) => band.sessions.length > 0);
  const nodes: ("earlier" | SessionView | (typeof bands)[number])[] = [
    "earlier",
    ...sessions.filter((session) => session.status === "missed"),
    ...bands.flatMap((band) => [band, ...band.sessions]),
  ];
  let nodeIndex = 0;
  return nodes.map((node): PathItem => {
    if (node !== "earlier" && "title" in node) return { kind: "band", key: node.key, title: node.title };
    const offset = OFFSETS[nodeIndex % OFFSETS.length];
    nodeIndex += 1;
    return node === "earlier"
      ? { kind: "earlier", key: "earlier", offset }
      : { kind: "session", key: node.id, offset, session: node };
  });
}

export function PathAgenda() {
  const { state } = useStudy();
  const nav = useMobileNav();
  const [openNode, setOpenNode] = useState<string | null>(null);
  const sessions = weekSessions(state);
  const earlierDone = sessions.filter((session) => session.date < STUDY_TODAY && session.done);
  const next = nextSession(state);
  const week = weekProgress(state);
  const toggle = (key: string) => setOpenNode((current) => (current === key ? null : key));

  return (
    <Screen title="Agenda" large trailing={<ProfileButton />}>
      <StatusChips />

      <div className="mt-6 flex flex-col items-center gap-2 pb-4">
        {pathItems(sessions).map((item) => {
          if (item.kind === "band") {
            return (
              <h3 key={item.key} className="mb-1 mt-5 rounded-full bg-muted px-3.5 py-1 text-[13px] font-semibold">
                {item.title}
              </h3>
            );
          }
          if (item.kind === "earlier") {
            return (
              <div key={item.key} className="flex w-full flex-col items-center">
                <ClusterNode
                  label={`Monday to Wednesday · ${earlierDone.length} done`}
                  offset={item.offset}
                  open={openNode === item.key}
                  onToggle={() => toggle(item.key)}
                />
                {openNode === item.key ? (
                  <NodeCard title="Earlier this week">
                    <ListGroup className="mx-0">
                      {earlierDone.map((session) => (
                        <SessionRow key={session.id} session={session} />
                      ))}
                    </ListGroup>
                  </NodeCard>
                ) : null}
              </div>
            );
          }
          return (
            <div key={item.key} className="flex w-full flex-col items-center">
              <PathNode
                session={item.session}
                offset={item.offset}
                next={next?.id === item.session.id}
                open={openNode === item.key}
                onToggle={() => toggle(item.key)}
              />
              {openNode === item.key ? <SessionCard session={item.session} /> : null}
            </div>
          );
        })}

        <button
          type="button"
          onClick={() => nav.push("week")}
          aria-label={`Week trophy, ${week.done} of ${week.planned} sessions`}
          className="mx-press mt-6 flex flex-col items-center gap-1.5"
        >
          <span
            className={cn(
              "grid size-[72px] place-items-center rounded-full",
              week.done === week.planned ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"
            )}
          >
            <Trophy className="size-8" aria-hidden />
          </span>
          <span className="text-[13px] font-semibold">Week trophy</span>
          <span className="text-[12px] text-muted-foreground">
            {week.done} of {week.planned}
          </span>
        </button>
      </div>
    </Screen>
  );
}

function PathNode({
  session,
  offset,
  next = false,
  open,
  onToggle,
}: {
  session: SessionView;
  offset: number;
  next?: boolean;
  open: boolean;
  onToggle: () => void;
}) {
  const Icon = goalIcon(session.goal);
  const missed = session.status === "missed";
  const size = next ? 80 : 64;
  const depth = "inset 0 -5px 0 rgb(0 0 0 / 0.12)";
  return (
    <div className="flex flex-col items-center" style={{ transform: `translateX(${offset}px)` }}>
      {next ? (
        <span className="mb-2 animate-bounce rounded-xl bg-card px-3 py-1 text-[13px] font-bold shadow motion-reduce:animate-none">
          Next
        </span>
      ) : null}
      <button
        type="button"
        aria-expanded={open}
        aria-label={`${session.goal.title}, ${sessionTiming(session)}`}
        onClick={onToggle}
        className={cn(
          "mx-press relative grid place-items-center rounded-full",
          missed && session.draft === null && "bg-recover/15 text-foreground ring-2 ring-recover",
          missed && session.draft === "let-go" && "bg-muted text-muted-foreground",
          !missed && session.status === "upcoming" && !session.done && "bg-muted text-muted-foreground"
        )}
        style={{
          width: size,
          height: size,
          boxShadow: next
            ? `${depth}, 0 0 0 5px var(--gm-page), 0 0 0 9px ${categoryInk(session.goal.category)}`
            : depth,
          ...(!missed && (session.done || session.status === "open") ? categoryTile(session.goal.category) : {}),
        }}
      >
        {session.done ? <Check className="size-7" strokeWidth={3} aria-hidden /> : <Icon className="size-7" aria-hidden />}
      </button>
      <span className={cn("mt-1.5 text-[12px] font-medium", missed && "text-muted-foreground")}>
        {missed ? (session.draft === "let-go" ? "Letting go" : "Detour") : session.goal.title}
      </span>
    </div>
  );
}

function ClusterNode({
  label,
  offset,
  open,
  onToggle,
}: {
  label: string;
  offset: number;
  open: boolean;
  onToggle: () => void;
}) {
  return (
    <div className="flex flex-col items-center" style={{ transform: `translateX(${offset}px)` }}>
      <button
        type="button"
        aria-expanded={open}
        aria-label={label}
        onClick={onToggle}
        className="mx-press grid size-14 place-items-center rounded-full bg-primary text-primary-foreground shadow-[inset_0_-5px_0_rgb(0_0_0/0.15)]"
      >
        <CheckCheck className="size-6" aria-hidden />
      </button>
      <span className="mt-1.5 text-[12px] font-medium text-muted-foreground">Mon–Wed</span>
    </div>
  );
}

function NodeCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div role="group" aria-label={title} className="mt-3 w-[calc(100%-32px)] rounded-[22px] bg-card p-4 shadow-[0_6px_24px_rgb(0_0_0/0.08)]">
      {children}
    </div>
  );
}

/** The popover a node opens in place: complete, reroute, or open the guidebook. */
function SessionCard({ session }: { session: SessionView }) {
  const { dispatch } = useStudy();
  const nav = useMobileNav();
  const reroutable = session.status === "missed" && session.draft === null;
  return (
    <NodeCard title={`${session.goal.title} details`}>
      <div className="flex items-center gap-3">
        <GoalGlyph goal={session.goal} size={44} />
        <div className="min-w-0 flex-1">
          <div className="type-item text-[17px] leading-tight">{session.goal.title}</div>
          <div className="text-[13px] text-muted-foreground">{sessionTiming(session)}</div>
        </div>
        {session.live && session.status !== "missed" ? <HoldComplete session={session} size="lg" /> : null}
      </div>

      {reroutable ? (
        <div className="mt-4">
          <p className="text-[14px]">Reroute it. Nothing changes until you save.</p>
          <ChipRow className="mt-2 -mx-4">
            {recoveryOptions(session.id).map((placement) => (
              <Chip
                key={`${placement.date}-${placement.time}`}
                onClick={() => dispatch({ type: "stage-move", id: session.id, placement })}
              >
                {placementLabel(placement)}
              </Chip>
            ))}
            <Chip onClick={() => dispatch({ type: "stage-let-go", id: session.id })}>Let it go</Chip>
          </ChipRow>
        </div>
      ) : null}

      {session.draft ? (
        <button
          type="button"
          onClick={() => dispatch({ type: "unstage", id: session.id })}
          className="mx-press mt-3 text-[14px] font-semibold"
        >
          Undo this change
        </button>
      ) : null}

      <SecondaryButton className="mt-4 w-full" onClick={() => nav.push("goal", { id: session.goal.id })}>
        Open guidebook
      </SecondaryButton>
    </NodeCard>
  );
}

type ChipKey = "streak" | "level" | "left";

/** Status chips that open their panel in place, under the row. */
function StatusChips() {
  const { state } = useStudy();
  const [open, setOpen] = useState<ChipKey | null>(null);
  const streak = records(state).activeWeeks;
  const level = levelProgress(state);
  const left = todaySessions(state).filter((session) => !session.done && session.draft !== "let-go");
  const toggle = (key: ChipKey) => setOpen((current) => (current === key ? null : key));

  return (
    <div className="mt-2">
      <ChipRow>
        <Chip
          selected={open === "streak"}
          aria-expanded={open === "streak"}
          aria-label={`Weekly streak, ${streak} weeks`}
          onClick={() => toggle("streak")}
        >
          <Flame className="size-4 text-today" aria-hidden />
          {streak} wk
        </Chip>
        <Chip
          selected={open === "level"}
          aria-expanded={open === "level"}
          aria-label={`Level ${level.level}`}
          onClick={() => toggle("level")}
        >
          <Zap className="size-4" aria-hidden />
          Lv {level.level}
        </Chip>
        <Chip
          selected={open === "left"}
          aria-expanded={open === "left"}
          aria-label={`${left.length} left today`}
          onClick={() => toggle("left")}
        >
          <Target className="size-4" aria-hidden />
          {left.length} left
        </Chip>
      </ChipRow>

      {open === "streak" ? <StreakPanel weeks={streak} /> : null}
      {open === "level" ? (
        <div className="mx-4 mt-3 rounded-[22px] bg-card p-4" role="group" aria-label="Level">
          <div className="flex items-baseline justify-between">
            <span className="type-item text-[17px]">Level {level.level}</span>
            <span className="text-[13px] tabular-nums text-muted-foreground">
              {formatNumber(level.value)} / {formatNumber(level.target)} XP
            </span>
          </div>
          <ProgressBar value={level.value} target={level.target} label="Level progress" className="mt-2.5 h-2.5" />
          <p className="mt-2.5 text-[14px] text-muted-foreground">
            {formatNumber(level.target - level.value)} XP to Level {level.level + 1}. Hard sessions earn 30 XP, medium
            20, easy 10.
          </p>
        </div>
      ) : null}
      {open === "left" ? (
        <div className="mt-3" role="group" aria-label="Left today">
          <ListGroup>
            {left.map((session) => (
              <SessionRow key={session.id} session={session} />
            ))}
          </ListGroup>
        </div>
      ) : null}
    </div>
  );
}

function StreakPanel({ weeks }: { weeks: number }) {
  return (
    <div className="mx-4 mt-3 rounded-[22px] bg-card p-4" role="group" aria-label="Weekly streak">
      <div className="type-item text-[17px]">{weeks} weeks in a row</div>
      <p className="text-[14px] text-muted-foreground">Every week with at least one session keeps it alive.</p>
      <StreakWeeks className="mt-3" />
    </div>
  );
}
