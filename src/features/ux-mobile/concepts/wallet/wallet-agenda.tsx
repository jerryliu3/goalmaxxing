"use client";

import { ProfileButton, SessionRow } from "@/features/ux-mobile/kit/blocks";
import { ListGroup, Section } from "@/features/ux-mobile/kit/primitives";
import { Screen } from "@/features/ux-mobile/kit/screen";
import { formatDate } from "@/features/ux-mobile/format";
import { nextSession, todayProgress, weekSessions, type SessionView } from "@/features/ux-mobile/model";
import { STUDY_TODAY } from "@/features/ux-mobile/seed";
import { useStudy } from "@/features/ux-mobile/study-state";
import { BoardingPass, PassStack, RebookPass } from "@/features/ux-mobile/concepts/wallet/wallet-passes";

/** Missed this week, or staged to move off a past day: both wait as a rebook pass until saved. */
function needsRebook(session: SessionView) {
  return (
    session.status === "missed" ||
    (session.draft === "move" && session.movedFrom !== null && session.movedFrom.date < STUDY_TODAY)
  );
}

/** Open passes first, soonest on top; finished ones stay in the stack behind them. */
function stackOrder(sessions: SessionView[]) {
  return [...sessions.filter((session) => !session.done), ...sessions.filter((session) => session.done)];
}

/** Today as passes: the next session up front, the rest stacked, slipped sessions waiting to rebook. */
export function WalletAgenda() {
  const { state } = useStudy();
  const sessions = weekSessions(state);
  const next = nextSession(state);
  const today = todayProgress(state);
  const rest = stackOrder(
    sessions.filter((session) => session.date === STUDY_TODAY && session.id !== next?.id && !needsRebook(session))
  );
  const rebook = sessions.filter(needsRebook);
  const comingUp = sessions.filter(
    (session) =>
      session.date > STUDY_TODAY && session.id !== next?.id && session.draft !== "let-go" && !needsRebook(session)
  );

  return (
    <Screen title="Today" large trailing={<ProfileButton />}>
      <p className="px-4 text-[15px] text-muted-foreground">
        {formatDate(STUDY_TODAY, "EEEE, MMMM d")} · {today.done} of {today.planned} done
      </p>
      {next ? (
        <BoardingPass session={next} />
      ) : (
        <div className="mx-4 mt-2 rounded-[26px] border border-dashed border-border px-5 py-8 text-center text-[15px] text-muted-foreground">
          Nothing left this week.
        </div>
      )}
      {rebook.map((session) => (
        <RebookPass key={session.id} session={session} />
      ))}
      <PassStack title="Rest of today" sessions={rest} />
      {comingUp.length > 0 ? (
        <Section title="Coming up">
          <ListGroup>
            {comingUp.map((session) => (
              <SessionRow key={session.id} session={session} />
            ))}
          </ListGroup>
        </Section>
      ) : null}
    </Screen>
  );
}
