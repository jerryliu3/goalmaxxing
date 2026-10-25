"use client";

import { cn } from "@/lib/utils";
import { challengeSummary, ProfileButton, type ChallengeView } from "@/features/ux-mobile/kit/blocks";
import { categoryTile } from "@/features/ux-mobile/kit/color";
import { useMobileNav } from "@/features/ux-mobile/kit/nav-context";
import { Avatar, Chip, ProgressBar, Section } from "@/features/ux-mobile/kit/primitives";
import { Screen } from "@/features/ux-mobile/kit/screen";
import { dayPhrase, formatDate } from "@/features/ux-mobile/format";
import { challenges, questProgress, STUDY_PARTNER, teamProgress } from "@/features/ux-mobile/model";
import { STUDY_PEOPLE, STUDY_QUEST, STUDY_TEAM, STUDY_USER } from "@/features/ux-mobile/seed";
import { useStudy } from "@/features/ux-mobile/study-state";
import { PASS_FIELD } from "@/features/ux-mobile/concepts/wallet/wallet-passes";

/** The quest you share with your partner, as one card you both carry. */
function SharedCard() {
  const { state, dispatch } = useStudy();
  const nav = useMobileNav();
  const quest = questProgress(state);
  const cheered = Boolean(state.cheered[STUDY_PARTNER.id]);
  const fields: [string, string][] = [
    ["You", String(quest.you)],
    [STUDY_PARTNER.name, String(quest.partner)],
    ["Ends", dayPhrase(quest.endsOn)],
  ];

  return (
    <section
      aria-label={`Shared with ${STUDY_PARTNER.name}`}
      className="mx-4 mt-2 overflow-hidden rounded-[26px] shadow-[0_10px_30px_rgb(0_0_0/0.12)]"
      style={categoryTile(STUDY_PARTNER.category)}
    >
      <div className="px-5 pb-4 pt-5">
        <div className="flex items-center gap-3">
          <span className="flex -space-x-2">
            <Avatar initials={STUDY_USER.initials} size={36} ring />
            <Avatar initials={STUDY_PARTNER.initials} size={36} ring />
          </span>
          <div className="min-w-0">
            <div className={cn(PASS_FIELD, "opacity-70")}>Shared card</div>
            <div className="type-item truncate text-[18px]">You and {STUDY_PARTNER.name}</div>
          </div>
        </div>
        <div className="mt-5 text-[15px] font-semibold">{STUDY_QUEST.title}</div>
        <div className="type-stat mt-1 text-[40px] leading-none tabular-nums">
          {quest.total}
          <span className="text-[17px] opacity-70"> of {quest.target}</span>
        </div>
        <ProgressBar value={quest.total} target={quest.target} color="currentColor" label="Shared quest progress" className="mt-3" />
        <dl className="mt-4 grid grid-cols-3 gap-2">
          {fields.map(([label, value]) => (
            <div key={label} className="min-w-0">
              <dt className={cn(PASS_FIELD, "opacity-70")}>{label}</dt>
              <dd className="truncate text-[15px] font-semibold tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
      </div>
      <div className="mx-perforation" aria-hidden />
      <div className="flex items-center justify-between gap-3 px-5 py-4">
        <span className="min-w-0 text-[14px]">
          {STUDY_PARTNER.name} is at {STUDY_PARTNER.weekDone} of {STUDY_PARTNER.weekPlanned} this week
        </span>
        <button
          type="button"
          disabled={cheered}
          onClick={() => {
            dispatch({ type: "cheer", id: STUDY_PARTNER.id });
            nav.toast(`You cheered ${STUDY_PARTNER.name}`);
          }}
          className="mx-press h-10 shrink-0 rounded-full bg-foreground px-4 text-[15px] font-semibold text-background disabled:opacity-60"
        >
          {cheered ? "Cheered" : `Cheer ${STUDY_PARTNER.name}`}
        </button>
      </div>
    </section>
  );
}

function CrewCard() {
  const { state } = useStudy();
  const nav = useMobileNav();
  const team = teamProgress(state);
  return (
    <Section title={STUDY_TEAM.name}>
      <div className="mx-4 rounded-[22px] bg-card p-4">
        <div className="type-stat text-[28px] leading-tight tabular-nums">
          {team.total}
          <span className="text-[15px] text-muted-foreground"> of {team.target} this week</span>
        </div>
        <ProgressBar value={team.total} target={team.target} label={`${STUDY_TEAM.name} this week`} className="mt-3" />
        <div role="group" aria-label="Crew members" className="mt-4 flex justify-between">
          {STUDY_PEOPLE.map((person) => (
            <button
              key={person.id}
              type="button"
              aria-label={`${person.name}: ${person.weekDone} of ${person.weekPlanned} this week`}
              onClick={() => nav.push("person", { id: person.id })}
              className="mx-press flex w-16 flex-col items-center gap-1.5"
            >
              <Avatar initials={person.initials} category={person.category} size={46} />
              <span className="text-[13px]">{person.name}</span>
              <span className="text-[12px] tabular-nums text-muted-foreground">
                {person.weekDone}/{person.weekPlanned}
              </span>
            </button>
          ))}
        </div>
      </div>
    </Section>
  );
}

/** A challenge as an event ticket: the event on top, your standing and Join on the stub. */
function EventPass({ challenge }: { challenge: ChallengeView }) {
  const { dispatch } = useStudy();
  return (
    <article aria-label={challenge.title} className="mx-4 overflow-hidden rounded-[22px] bg-card">
      <div className="px-4 pb-3.5 pt-4">
        <div className={cn(PASS_FIELD, "text-muted-foreground")}>
          Event · {formatDate(challenge.startsOn, "MMM d")} – {formatDate(challenge.endsOn, "MMM d")}
        </div>
        <div className="type-item mt-0.5 text-[18px]">{challenge.title}</div>
        {challenge.joined ? (
          <ProgressBar value={challenge.progress} target={challenge.target} label={`${challenge.title} progress`} className="mt-3" />
        ) : null}
      </div>
      <div className="mx-perforation text-muted-foreground" aria-hidden />
      <div className="flex items-center justify-between gap-3 px-4 py-3">
        <span className="min-w-0 truncate text-[13px] text-muted-foreground">{challengeSummary(challenge)}</span>
        <Chip selected={challenge.joined} onClick={() => dispatch({ type: "toggle-join", id: challenge.id })}>
          {challenge.joined ? "Joined" : "Join"}
        </Chip>
      </div>
    </article>
  );
}

/** People as cards you carry: the shared quest card, the crew, and challenges as event passes. */
export function WalletCommunity() {
  const { state } = useStudy();
  return (
    <Screen title="Community" large trailing={<ProfileButton />}>
      <SharedCard />
      <CrewCard />
      <Section title="Challenges">
        <div className="space-y-3">
          {challenges(state).map((challenge) => (
            <EventPass key={challenge.id} challenge={challenge} />
          ))}
        </div>
      </Section>
    </Screen>
  );
}
