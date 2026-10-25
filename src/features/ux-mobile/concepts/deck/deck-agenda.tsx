"use client";

import { useState } from "react";
import { CalendarClock, Layers, LayoutList, X } from "lucide-react";
import { recoveryPromptText } from "@/lib/planner/recovery/model";
import { cn } from "@/lib/utils";
import { ProfileButton, ReviewRow, SessionRow, sessionTiming } from "@/features/ux-mobile/kit/blocks";
import { Pips } from "@/features/ux-mobile/kit/charts";
import { categoryTile } from "@/features/ux-mobile/kit/color";
import { useMobileNav } from "@/features/ux-mobile/kit/nav-context";
import { goalIcon, HoldComplete, IconButton, ListGroup, useToggleSession } from "@/features/ux-mobile/kit/primitives";
import { Screen } from "@/features/ux-mobile/kit/screen";
import { formatDate, shiftDate } from "@/features/ux-mobile/format";
import {
  daySessions,
  EFFORT_LABEL,
  EFFORT_XP,
  goalWeek,
  progressOf,
  slippedSessions,
  todaySessions,
  type SessionView,
} from "@/features/ux-mobile/model";
import { STUDY_TODAY } from "@/features/ux-mobile/seed";
import { useStudy } from "@/features/ux-mobile/study-state";
import { SwipeDeck, type DeckCard } from "@/features/ux-mobile/concepts/deck/deck-swipe";

const REVIEW_CARD = "review";

function SessionCard({ session }: { session: SessionView }) {
  const { state } = useStudy();
  const week = goalWeek(state, session.goal.id);
  const Icon = goalIcon(session.goal);
  return (
    <div className="flex h-full flex-col rounded-[28px] p-6 shadow-[0_14px_40px_rgb(0_0_0/0.14)]" style={categoryTile(session.goal.category)}>
      <div className="flex items-center justify-between text-[13px] font-semibold opacity-75">
        <span>{EFFORT_LABEL[session.goal.effort]}</span>
        <span>+{EFFORT_XP[session.goal.effort]} XP</span>
      </div>
      <Icon className="mt-auto size-16" strokeWidth={1.6} aria-hidden />
      <div className="type-title mt-5 text-[38px] leading-[1.02]">{session.goal.title}</div>
      <div className="mt-2 text-[17px] font-semibold">{sessionTiming(session)}</div>
      <p className="mt-2 line-clamp-2 text-[15px] opacity-80">{session.goal.note}</p>
      <div className="mt-5 flex items-center gap-2 text-[13px] font-medium">
        <Pips done={week.done} total={week.planned} size={9} color="currentColor" />
        <span className="opacity-80">
          {week.done} of {week.planned} this week
        </span>
      </div>
    </div>
  );
}

function ReviewCard({ count, title }: { count: number; title: string }) {
  const nav = useMobileNav();
  return (
    <div className="flex h-full flex-col rounded-[28px] border border-dashed border-border bg-card p-6">
      <span aria-hidden className="size-3 rounded-full bg-recover" />
      <div className="type-title mt-auto text-[34px] leading-[1.05]">{recoveryPromptText(count)}</div>
      <p className="mt-2 text-[16px] text-muted-foreground">
        {count === 1
          ? `${title} didn't happen. Move it or let it go.`
          : "Some sessions didn't happen. Move them or let them go."}{" "}
        Nothing changes until you save.
      </p>
      <button
        type="button"
        onClick={() => nav.openSheet("recovery")}
        className="mx-press mt-6 h-12 rounded-full bg-primary text-[16px] font-semibold text-primary-foreground"
      >
        Review
      </button>
    </div>
  );
}

function DayCleared() {
  const { state } = useStudy();
  const tomorrow = daySessions(state, shiftDate(STUDY_TODAY, 1)).filter((session) => session.draft !== "let-go");
  return (
    <section aria-label="Day cleared" className="flex h-full flex-col rounded-[28px] bg-card p-6">
      <div className="type-title text-[34px] leading-[1.05]">Day cleared</div>
      <p className="mt-2 text-[16px] text-muted-foreground">Nothing left today. Here is what tomorrow starts with.</p>
      {tomorrow[0] ? (
        <ListGroup className="mx-0 mt-auto bg-muted/50">
          <SessionRow session={tomorrow[0]} />
        </ListGroup>
      ) : null}
      <ListGroup className="mx-0 mt-3 bg-muted/50 empty:hidden">
        <ReviewRow />
      </ListGroup>
    </section>
  );
}

/** The day's shape stays visible above the deck: one segment per session. */
function DayProgress({ sessions }: { sessions: SessionView[] }) {
  const today = progressOf(sessions);
  return (
    <div className="mx-4 mb-4">
      <div role="img" aria-label={`${today.done} of ${today.planned} done today`} className="flex gap-1">
        {sessions.map((session) => (
          <span key={session.id} className={cn("h-1.5 flex-1 rounded-full", session.done ? "bg-primary" : "bg-muted")} />
        ))}
      </div>
      <div className="mt-1.5 text-[13px] text-muted-foreground">
        {today.done} of {today.planned} done today
      </div>
    </div>
  );
}

/** Today's open sessions as a deck: right completes, left is "not now", and the review comes last. */
export function DeckAgenda() {
  const { state } = useStudy();
  const nav = useMobileNav();
  const toggle = useToggleSession();
  const [later, setLater] = useState<string[]>([]);
  const [reviewLater, setReviewLater] = useState(false);
  const [rows, setRows] = useState(false);

  const today = todaySessions(state).filter((session) => session.draft !== "let-go");
  const open = today.filter((session) => !session.done);
  const ordered = [
    ...open.filter((session) => !later.includes(session.id)),
    ...later.flatMap((id) => open.filter((session) => session.id === id)),
  ];
  const slipped = slippedSessions(state);
  const sendBack = (id: string) => setLater((current) => [...current.filter((item) => item !== id), id]);

  const cards: DeckCard[] = ordered.map((session) => ({
    id: session.id,
    label: `${session.goal.title}, ${sessionTiming(session)}`,
    content: <SessionCard session={session} />,
    right: { label: "Done", run: () => toggle(session) },
    left: { label: "Not now", run: () => sendBack(session.id) },
  }));
  if (slipped.length > 0 && !reviewLater) {
    cards.push({
      id: REVIEW_CARD,
      label: recoveryPromptText(slipped.length),
      content: <ReviewCard count={slipped.length} title={slipped[0].goal.title} />,
      left: { label: "Not now", run: () => setReviewLater(true) },
    });
  }

  return (
    <Screen
      title="Today"
      trailing={
        <>
          <IconButton label="List view" aria-pressed={rows} onClick={() => setRows(!rows)}>
            {rows ? <Layers className="size-[22px]" /> : <LayoutList className="size-[22px]" />}
          </IconButton>
          <ProfileButton />
        </>
      }
    >
      <div className="px-4 pb-2 pt-1 text-[15px] text-muted-foreground">{formatDate(STUDY_TODAY, "EEEE, MMMM d")}</div>
      <DayProgress sessions={today} />
      {rows ? (
        <>
          <ListGroup className="empty:hidden">
            <ReviewRow />
          </ListGroup>
          <ListGroup className="mt-3">
            {today.map((session) => (
              <SessionRow key={session.id} session={session} />
            ))}
          </ListGroup>
        </>
      ) : (
        <SwipeDeck
          label="Today's deck"
          cards={cards}
          empty={<DayCleared />}
          controls={(fling, top) => {
            const session = ordered.find((item) => item.id === top.id);
            return (
              <>
                <IconButton label="Not now" variant="tinted" className="size-14" onClick={() => fling("left")}>
                  <X className="size-6" />
                </IconButton>
                {session ? (
                  <>
                    <IconButton
                      label="Move"
                      variant="tinted"
                      className="size-14"
                      onClick={() => nav.openSheet("session", { id: session.id })}
                    >
                      <CalendarClock className="size-6" />
                    </IconButton>
                    <HoldComplete session={session} size="lg" />
                  </>
                ) : null}
              </>
            );
          }}
        />
      )}
      {rows ? null : (
        <p className="mt-4 px-8 text-center text-[13px] text-muted-foreground">
          Swipe right when it is done, left for not now. Hold the check to complete.
        </p>
      )}
    </Screen>
  );
}
