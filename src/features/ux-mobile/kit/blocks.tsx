"use client";

import { Check, Sparkles } from "lucide-react";
import type { ChallengeMetric } from "@/features/social/types";
import { recoveryPromptText } from "@/lib/planner/recovery/model";
import { cn } from "@/lib/utils";
import { Ring } from "@/features/ux-mobile/kit/charts";
import { categoryInk } from "@/features/ux-mobile/kit/color";
import { useMobileNav } from "@/features/ux-mobile/kit/nav-context";
import {
  Avatar,
  Chip,
  ChipRow,
  GoalGlyph,
  HoldComplete,
  IconButton,
  ListGroup,
  ListRow,
  PrimaryButton,
  ProgressBar,
  Section,
} from "@/features/ux-mobile/kit/primitives";
import { Screen } from "@/features/ux-mobile/kit/screen";
import { dayLabel, dayPhrase, formatDate, formatTime, placementLabel, relativeTime } from "@/features/ux-mobile/format";
import {
  cadenceLabel,
  challenges,
  EFFORT_LABEL,
  isPinned,
  MAX_PINS,
  pinnedCount,
  recoveryOptions,
  scheduleLabel,
  seasonStandings,
  slippedSessions,
  WEEKDAY_LETTER,
  type SessionView,
} from "@/features/ux-mobile/model";
import {
  STUDY_PEOPLE,
  STUDY_SEASON,
  STUDY_TEAM,
  STUDY_TODAY,
  STUDY_USER,
  type StudyGoal,
} from "@/features/ux-mobile/seed";
import { useStudy } from "@/features/ux-mobile/study-state";

const NUMBER = new Intl.NumberFormat("en-US");

export function formatNumber(value: number) {
  return NUMBER.format(value);
}

const CHALLENGE_UNIT: Partial<Record<ChallengeMetric, string>> = {
  distinct_active_days: "days",
  completions_count: "sessions",
  category_xp: "XP",
  total_xp: "XP",
};

export type ChallengeView = ReturnType<typeof challenges>[number];

export function challengeSummary(challenge: ChallengeView) {
  const unit = CHALLENGE_UNIT[challenge.metric] ?? "";
  const days = `${challenge.daysLeft} ${challenge.daysLeft === 1 ? "day" : "days"} left`;
  return challenge.joined
    ? `${formatNumber(challenge.progress)} of ${formatNumber(challenge.target)} ${unit} · ${days}`
    : `${formatNumber(challenge.participants)} joined · ${days}`;
}

/** When a session happens, in the words a phone row has room for. */
export function sessionTiming(session: SessionView) {
  if (session.draft === "let-go") return "Letting go · not saved";
  if (session.draft === "move") return `${placementLabel(session)} · not saved`;
  if (session.status === "missed") return `Missed ${dayPhrase(session.date)}`;
  if (session.date !== STUDY_TODAY) return `${dayLabel(session.date)} · ${formatTime(session.time)}`;
  if (session.done) return `${formatTime(session.time)} · Done`;
  const relative = relativeTime(session.time);
  return relative ? `${formatTime(session.time)} · ${relative}` : formatTime(session.time);
}

/** The avatar is a button: profile and settings open as a sheet. */
export function ProfileButton() {
  const nav = useMobileNav();
  return (
    <button
      type="button"
      aria-label="Profile and settings"
      onClick={() => nav.openSheet("profile")}
      className="mx-press grid size-11 place-items-center"
    >
      <Avatar initials={STUDY_USER.initials} size={32} />
    </button>
  );
}

export function CoachButton({ question }: { question?: string }) {
  const nav = useMobileNav();
  return (
    <IconButton label="Ask coach" onClick={() => nav.openSheet("coach", question ? { q: question } : undefined)}>
      <Sparkles className="size-[22px]" />
    </IconButton>
  );
}

/** A session row: the title opens the session (a sheet by default); the hold control completes it in place. */
export function SessionRow({
  session,
  onPress,
  className,
}: {
  session: SessionView;
  onPress?: () => void;
  className?: string;
}) {
  const nav = useMobileNav();
  return (
    <ListRow
      className={className}
      leading={<GoalGlyph goal={session.goal} size={36} />}
      title={session.goal.title}
      titleClassName={cn(session.draft === "let-go" && "line-through", session.done && "text-muted-foreground")}
      subtitle={sessionTiming(session)}
      onPress={onPress ?? (() => nav.openSheet("session", { id: session.id }))}
      chevron={false}
      trailing={session.live && session.status !== "missed" ? <HoldComplete session={session} /> : null}
    />
  );
}

/** Suggested slots for a slipped session, or let it go; both stage until the Save bar. */
export function RerouteChips({ session, className }: { session: SessionView; className?: string }) {
  const { dispatch } = useStudy();
  if (session.status !== "missed" || session.draft !== null) return null;
  return (
    <ChipRow className={className}>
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
  );
}

export function UndoStaged({ session, className }: { session: SessionView; className?: string }) {
  const { dispatch } = useStudy();
  if (!session.draft) return null;
  return (
    <button
      type="button"
      onClick={() => dispatch({ type: "unstage", id: session.id })}
      className={cn("mx-press text-[14px] font-semibold", className)}
    >
      Undo this change
    </button>
  );
}

/** Pin or unpin from anywhere, holding to the pin limit. */
export function usePinToggle() {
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

/** The quiet entry into recovery: nothing happens until Review is pressed. */
export function ReviewRow({ className }: { className?: string }) {
  const { state } = useStudy();
  const nav = useMobileNav();
  const slipped = slippedSessions(state);
  if (slipped.length === 0) return null;
  const first = slipped[0];
  return (
    <ListRow
      className={className}
      leading={<span aria-hidden className="mx-1.5 size-2.5 rounded-full bg-recover" />}
      title={recoveryPromptText(slipped.length)}
      subtitle={slipped.length === 1 ? `${first.goal.title} · ${dayLabel(first.date)}` : "Move them or let them go"}
      chevron={false}
      trailing={
        <button
          type="button"
          onClick={() => nav.openSheet("recovery")}
          className="mx-press h-9 rounded-full border border-border px-3.5 text-[14px] font-semibold"
        >
          Review
        </button>
      }
    />
  );
}

/** The goal's plan as facts, the same on every goal page. */
export function GoalPlanList({ goal }: { goal: StudyGoal }) {
  const rows: [string, string][] = [
    ["Cadence", cadenceLabel(goal)],
    ["Schedule", scheduleLabel(goal)],
    ["Time", formatTime(goal.time)],
    ["Effort", EFFORT_LABEL[goal.effort]],
    ["Until", goal.until ? formatDate(goal.until, "MMM d, yyyy") : "No end date"],
  ];
  if (goal.reward) rows.push(["Reward", goal.reward]);
  return (
    <ListGroup>
      {rows.map(([label, value]) => (
        <ListRow
          key={label}
          title={label}
          chevron={false}
          trailing={<span className="max-w-[200px] truncate text-[15px] text-muted-foreground">{value}</span>}
        />
      ))}
    </ListGroup>
  );
}

export function ChallengeRow({ challenge }: { challenge: ChallengeView }) {
  const { dispatch } = useStudy();
  return (
    <div className="px-4 py-3">
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <div className="type-item truncate text-[16px]">{challenge.title}</div>
          <div className="truncate text-[13px] text-muted-foreground">{challengeSummary(challenge)}</div>
        </div>
        <Chip selected={challenge.joined} onClick={() => dispatch({ type: "toggle-join", id: challenge.id })}>
          {challenge.joined ? "Joined" : "Join"}
        </Chip>
      </div>
      {challenge.joined ? (
        <ProgressBar
          value={challenge.progress}
          target={challenge.target}
          label={`${challenge.title} progress`}
          className="mt-2.5"
        />
      ) : null}
    </div>
  );
}

export function ChallengeList() {
  const { state } = useStudy();
  return (
    <ListGroup>
      {challenges(state).map((challenge) => (
        <ChallengeRow key={challenge.id} challenge={challenge} />
      ))}
    </ListGroup>
  );
}

export function SeasonScreen() {
  return (
    <Screen title={STUDY_SEASON.title}>
      <p className="px-4 pt-1 text-[14px] text-muted-foreground">
        Season XP from every session. Ends {formatDate(STUDY_SEASON.endsOn, "MMMM d")}.
      </p>
      <div className="mt-4">
        <SeasonList />
      </div>
    </Screen>
  );
}

/** A teammate's week: their ring, today, and one cheer. */
export function PersonScreen({ personId }: { personId: string }) {
  const { state, dispatch } = useStudy();
  const nav = useMobileNav();
  const person = STUDY_PEOPLE.find((item) => item.id === personId)!;
  const cheered = Boolean(state.cheered[person.id]);
  const ink = categoryInk(person.category);
  return (
    <Screen title={person.name}>
      <div className="flex flex-col items-center px-4 pt-2 text-center">
        <Ring
          size={124}
          stroke={11}
          value={person.weekDone}
          target={person.weekPlanned}
          color={ink}
          label={`${person.name}: ${person.weekDone} of ${person.weekPlanned} this week`}
        >
          <span className="type-figure text-[32px] leading-none tabular-nums">{person.weekDone}</span>
          <span className="text-[12px] text-muted-foreground">of {person.weekPlanned}</span>
        </Ring>
        <p className="mt-3 text-[15px] text-muted-foreground">
          {person.streakWeeks} weeks in a row · {person.relation === "partner" ? "Your partner" : STUDY_TEAM.name}
        </p>
        <PrimaryButton
          className="mt-4"
          disabled={cheered}
          onClick={() => {
            dispatch({ type: "cheer", id: person.id });
            nav.toast(`You cheered ${person.name}`);
          }}
        >
          {cheered ? "Cheered" : `Cheer ${person.name}`}
        </PrimaryButton>
      </div>

      <Section title="Today">
        {person.today.length > 0 ? (
          <ListGroup>
            {person.today.map((item) => (
              <ListRow
                key={item.title}
                leading={
                  <span
                    aria-hidden
                    className={cn("grid size-7 place-items-center rounded-full", !item.done && "border border-border")}
                    style={item.done ? { backgroundColor: ink, color: "var(--card)" } : undefined}
                  >
                    {item.done ? <Check className="size-4" strokeWidth={3} /> : null}
                  </span>
                }
                title={item.title}
                subtitle={item.done ? "Done" : formatTime(item.time)}
                chevron={false}
              />
            ))}
          </ListGroup>
        ) : (
          <p className="px-4 text-[15px] text-muted-foreground">Nothing planned today.</p>
        )}
      </Section>

      <Section title="This week">
        <div className="mx-4 flex justify-between rounded-[22px] bg-card px-4 py-3">
          {WEEKDAY_LETTER.map((letter, index) => (
            <span key={index} className="flex flex-col items-center gap-1.5 text-[12px] text-muted-foreground">
              {letter}
              <span
                aria-hidden
                className={cn("size-3 rounded-full", !person.activeDays[index] && "bg-muted")}
                style={person.activeDays[index] ? { backgroundColor: ink } : undefined}
              />
            </span>
          ))}
        </div>
      </Section>
    </Screen>
  );
}

export function SeasonList({ limit }: { limit?: number }) {
  const { state } = useStudy();
  const rows = seasonStandings(state);
  return (
    <ListGroup>
      {(limit ? rows.slice(0, limit) : rows).map((row) => (
        <ListRow
          key={row.id}
          leading={<span className="w-6 text-center text-[15px] tabular-nums text-muted-foreground">{row.rank}</span>}
          title={row.name}
          titleClassName={row.id === "you" ? "font-semibold" : undefined}
          chevron={false}
          trailing={<span className="text-[15px] tabular-nums">{formatNumber(row.value)} XP</span>}
        />
      ))}
    </ListGroup>
  );
}
