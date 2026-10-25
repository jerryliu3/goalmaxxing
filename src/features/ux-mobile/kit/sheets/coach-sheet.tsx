"use client";

import { useState, type FormEvent } from "react";
import { ArrowUp, Check } from "lucide-react";
import { cn } from "@/lib/utils";
import { useMobileNav } from "@/features/ux-mobile/kit/nav-context";
import { Chip, GoalGlyph, IconButton } from "@/features/ux-mobile/kit/primitives";
import { Sheet } from "@/features/ux-mobile/kit/sheet";
import { dayPhrase, formatDate, formatTime, placementLabel, shiftDate } from "@/features/ux-mobile/format";
import {
  goalWeeklySeries,
  recoveryOptions,
  scoreSeries,
  slippedSessions,
  todaySessions,
  weekProgress,
  weekSessions,
  type Placement,
  type SessionView,
  type StudyState,
} from "@/features/ux-mobile/model";
import { STUDY_TODAY } from "@/features/ux-mobile/seed";
import { useStudy } from "@/features/ux-mobile/study-state";

interface CoachMessage {
  id: string;
  from: "you" | "coach";
  text: string;
  proposal?: { session: SessionView; placement: Placement };
}

export function coachBriefing(state: StudyState) {
  const week = weekProgress(state);
  const open = todaySessions(state).filter((session) => !session.done);
  const slipped = slippedSessions(state)[0];
  const option = slipped ? recoveryOptions(slipped.id)[0] : undefined;
  const today = open.length
    ? `${open.length} left today, starting with ${open[0].goal.title} at ${formatTime(open[0].time)}.`
    : "Today is done.";
  const recovery =
    slipped && option
      ? ` ${slipped.goal.title} slipped ${dayPhrase(slipped.date)}; ${placementLabel(option).replace(" · ", " at ")} is open.`
      : "";
  return `You're ${week.done} of ${week.planned} this week. ${today}${recovery}`;
}

function coachReply(question: string, state: StudyState, id: string): CoachMessage {
  const text = question.toLowerCase();
  const slipped = slippedSessions(state)[0];
  if (slipped && /find time|move|recover/.test(text)) {
    const placement = recoveryOptions(slipped.id)[0];
    if (placement) {
      return {
        id,
        from: "coach",
        text: `${formatDate(placement.date, "EEEE")} at ${formatTime(placement.time)} is open and leaves a rest day before your next ${slipped.goal.title.toLowerCase()} session. Stage it and save when the week looks right.`,
        proposal: { session: slipped, placement },
      };
    }
  }
  if (slipped && /why|slip/.test(text)) {
    const misses = goalWeeklySeries(state, slipped.goal.id, 13)
      .slice(0, -1)
      .reduce((sum, week) => sum + (week.planned - week.done), 0);
    return {
      id,
      from: "coach",
      text: `${slipped.goal.title} is your only hard session after work. It has slipped ${misses} times in 12 weeks, always in an evening slot.`,
    };
  }
  if (/tomorrow/.test(text)) {
    const tomorrow = weekSessions(state).filter((session) => session.date === shiftDate(STUDY_TODAY, 1));
    const list = tomorrow.map((session) => `${session.goal.title} at ${formatTime(session.time)}`).join(" and ");
    const option = slipped ? recoveryOptions(slipped.id)[0] : undefined;
    const recovery =
      slipped && option
        ? ` ${slipped.goal.title} from ${dayPhrase(slipped.date)} still needs a slot; ${placementLabel(option).replace(" · ", " at ")} keeps tomorrow as planned.`
        : "";
    return {
      id,
      from: "coach",
      text: tomorrow.length ? `Tomorrow has ${list}.${recovery}` : "Tomorrow is clear. Nothing is planned.",
    };
  }
  if (/week|going|how/.test(text)) {
    const scores = scoreSeries(state);
    return {
      id,
      from: "coach",
      text: `${coachBriefing(state)} Your Goal score is ${scores[scores.length - 1]}, up ${scores[scores.length - 1] - scores[0]} over 12 weeks.`,
    };
  }
  return { id, from: "coach", text: "This prototype answers from your plan only. Try one of the suggestions below." };
}

export function CoachSheet({ question }: { question?: string }) {
  const { state, dispatch } = useStudy();
  const nav = useMobileNav();
  const [messages, setMessages] = useState<CoachMessage[]>(() =>
    question
      ? [{ id: "q0", from: "you", text: question }, coachReply(question, state, "r0")]
      : [{ id: "hello", from: "coach", text: coachBriefing(state) }]
  );
  const [draft, setDraft] = useState("");
  const slipped = slippedSessions(state)[0];
  const prompts = [
    "How's my week going?",
    slipped ? `Why did ${slipped.goal.title} slip?` : null,
    slipped ? `Find time for ${slipped.goal.title}` : null,
    "How should I plan tomorrow?",
  ].filter((prompt): prompt is string => prompt !== null);

  const ask = (text: string) => {
    setMessages((current) => [
      ...current,
      { id: `q${current.length}`, from: "you", text },
      coachReply(text, state, `r${current.length}`),
    ]);
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!draft.trim()) return;
    ask(draft.trim());
    setDraft("");
  };

  return (
    <Sheet
      title="Coach"
      subtitle="Reads the same plan you see"
      detents={["medium", "large"]}
      footer={
        <form onSubmit={submit} className="flex items-center gap-2">
          <input
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            placeholder="Ask about your plan"
            aria-label="Ask coach"
            className="h-11 min-w-0 flex-1 rounded-full bg-muted px-4 text-[16px] outline-none placeholder:text-muted-foreground"
          />
          <IconButton label="Send" variant="primary" type="submit" className="size-11">
            <ArrowUp className="size-5" />
          </IconButton>
        </form>
      }
    >
      <div className="space-y-3 pt-1" role="log" aria-label="Coach conversation">
        {messages.map((message) => (
          <div key={message.id} className={cn("flex", message.from === "you" && "justify-end")}>
            <div
              className={cn(
                "max-w-[85%] rounded-[20px] px-4 py-2.5 text-[15px] leading-relaxed",
                message.from === "you" ? "bg-primary text-primary-foreground" : "bg-muted"
              )}
            >
              {message.text}
              {message.proposal ? (
                <ProposalCard
                  proposal={message.proposal}
                  staged={Boolean(state.draft[message.proposal.session.id])}
                  onStage={() => {
                    const { session, placement } = message.proposal!;
                    dispatch({ type: "stage-move", id: session.id, placement });
                    nav.toast(`${session.goal.title} move staged`, () => dispatch({ type: "unstage", id: session.id }));
                  }}
                />
              ) : null}
            </div>
          </div>
        ))}
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        {prompts.map((prompt) => (
          <Chip key={prompt} onClick={() => ask(prompt)}>
            {prompt}
          </Chip>
        ))}
      </div>
    </Sheet>
  );
}

function ProposalCard({
  proposal,
  staged,
  onStage,
}: {
  proposal: { session: SessionView; placement: Placement };
  staged: boolean;
  onStage: () => void;
}) {
  return (
    <div className="mt-3 flex items-center gap-3 rounded-[16px] bg-card p-3 text-card-foreground">
      <GoalGlyph goal={proposal.session.goal} size={34} />
      <div className="min-w-0 flex-1 text-[14px] leading-snug">
        <div className="font-medium">Move {proposal.session.goal.title}</div>
        <div className="text-muted-foreground">{placementLabel(proposal.placement)}</div>
      </div>
      <button
        type="button"
        onClick={onStage}
        disabled={staged}
        className="mx-press inline-flex h-9 items-center gap-1 rounded-full bg-primary px-3.5 text-[14px] font-semibold text-primary-foreground disabled:bg-muted disabled:text-muted-foreground"
      >
        {staged ? (
          <>
            <Check className="size-4" aria-hidden /> Staged
          </>
        ) : (
          "Stage"
        )}
      </button>
    </div>
  );
}
