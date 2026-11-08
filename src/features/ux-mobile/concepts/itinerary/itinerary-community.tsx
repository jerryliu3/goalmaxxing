"use client";

import { useState, type FormEvent } from "react";
import { ArrowUp, Trophy } from "lucide-react";
import { cn } from "@/lib/utils";
import { ChallengeRow, ProfileButton } from "@/features/ux-mobile/kit/blocks";
import { useMobileNav } from "@/features/ux-mobile/kit/nav-context";
import { Avatar, IconButton, ListGroup, ListRow, Section, SnapRow } from "@/features/ux-mobile/kit/primitives";
import { Screen } from "@/features/ux-mobile/kit/screen";
import { challenges, kudosCount } from "@/features/ux-mobile/model";
import { STUDY_MOMENTS, STUDY_PEOPLE, STUDY_THREADS, type StudyMoment } from "@/features/ux-mobile/seed";
import { useStudy } from "@/features/ux-mobile/study-state";

type Thread = (typeof STUDY_THREADS)[number];

/** Moments that ride inside each thread as cards you can act on. */
const THREAD_MOMENTS: Record<string, string[]> = {
  maya: ["m-maya-yoga"],
  sunrise: ["m-jordan-finish", "m-priya-streak"],
};
const THREAD_CHALLENGES: Record<string, string[]> = {
  challenges: ["october", "deep-sprint"],
};

function ThreadAvatar({ thread }: { thread: Thread }) {
  if (thread.kind === "system") {
    return (
      <span aria-hidden className="grid size-11 shrink-0 place-items-center rounded-full bg-muted">
        <Trophy className="size-5" />
      </span>
    );
  }
  const person = STUDY_PEOPLE.find((item) => item.id === thread.id);
  return person ? (
    <Avatar initials={person.initials} category={person.category} size={44} />
  ) : (
    <span aria-hidden className="flex -space-x-4">
      {STUDY_PEOPLE.filter((item) => item.relation === "team")
        .slice(0, 2)
        .map((item) => (
          <Avatar key={item.id} initials={item.initials} category={item.category} size={32} className="ring-2 ring-card" />
        ))}
    </span>
  );
}

/** An inbox: every conversation in one list, each opening to its thread. */
export function ItineraryCommunity() {
  const nav = useMobileNav();
  const [read, setRead] = useState<string[]>([]);

  return (
    <Screen title="Messages" large trailing={<ProfileButton />}>
      <ListGroup className="mt-2">
        {STUDY_THREADS.map((thread) => {
          const unread = read.includes(thread.id) ? 0 : thread.unread;
          return (
            <ListRow
              key={thread.id}
              leading={<ThreadAvatar thread={thread} />}
              title={thread.title}
              titleClassName={cn(unread > 0 && "font-semibold")}
              subtitle={thread.last}
              chevron={false}
              onPress={() => {
                setRead([...read, thread.id]);
                nav.push("thread", { id: thread.id });
              }}
              trailing={
                <span className="flex flex-col items-end gap-1">
                  <span className="text-[12px] text-muted-foreground">{thread.time}</span>
                  {unread > 0 ? (
                    <span className="grid h-5 min-w-5 place-items-center rounded-full bg-primary px-1.5 text-[11px] font-semibold text-primary-foreground">
                      <span className="sr-only">Unread: </span>
                      {unread}
                    </span>
                  ) : null}
                </span>
              }
            />
          );
        })}
      </ListGroup>

      <Section title="Your people">
        <SnapRow label="Your people">
          {STUDY_PEOPLE.map((person) => (
            <button
              key={person.id}
              type="button"
              onClick={() => nav.push("person", { id: person.id })}
              className="mx-press flex w-16 flex-col items-center gap-1.5"
            >
              <Avatar initials={person.initials} category={person.category} size={56} />
              <span className="text-[13px]">{person.name}</span>
            </button>
          ))}
        </SnapRow>
      </Section>
    </Screen>
  );
}

/** One conversation, with the moments it's about inline so you can cheer without leaving. */
export function ItineraryThreadScreen({ threadId }: { threadId: string }) {
  const { state } = useStudy();
  const thread = STUDY_THREADS.find((item) => item.id === threadId)!;
  const [sent, setSent] = useState<string[]>([]);
  const [draft, setDraft] = useState("");
  const moments = (THREAD_MOMENTS[thread.id] ?? []).map((id) => STUDY_MOMENTS.find((moment) => moment.id === id)!);
  const cards = challenges(state).filter((challenge) => (THREAD_CHALLENGES[thread.id] ?? []).includes(challenge.id));

  const send = (event: FormEvent) => {
    event.preventDefault();
    if (!draft.trim()) return;
    setSent([...sent, draft.trim()]);
    setDraft("");
  };

  return (
    <Screen
      title={thread.title}
      footer={
        thread.kind === "system" ? undefined : (
          <form onSubmit={send} className="flex items-center gap-2">
            <input
              aria-label={`Message ${thread.title}`}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              placeholder="Message"
              className="h-11 min-w-0 flex-1 rounded-full bg-muted px-4 text-[15px] outline-none placeholder:text-muted-foreground"
            />
            <IconButton label="Send" variant="primary" type="submit" disabled={!draft.trim()} className="disabled:opacity-40">
              <ArrowUp className="size-5" />
            </IconButton>
          </form>
        )
      }
    >
      <ol aria-label="Conversation" className="space-y-2 px-4 pt-1">
        {thread.messages.map((message) => (
          <Bubble
            key={message.id}
            from={message.from}
            text={message.text}
            time={message.time}
            showSender={thread.kind === "team"}
          />
        ))}
        {moments.map((moment) => (
          <MomentCard key={moment.id} moment={moment} />
        ))}
        {cards.length > 0 ? (
          <li className="overflow-hidden rounded-[20px] bg-card [&>*+*]:border-t [&>*+*]:border-border">
            {cards.map((challenge) => (
              <ChallengeRow key={challenge.id} challenge={challenge} />
            ))}
          </li>
        ) : null}
        {sent.map((text, index) => (
          <Bubble key={`sent-${index}`} from="you" text={text} time="Now" />
        ))}
      </ol>
    </Screen>
  );
}

function Bubble({
  from,
  text,
  time,
  showSender = false,
}: {
  from: string;
  text: string;
  time: string;
  showSender?: boolean;
}) {
  const mine = from === "you";
  const sender = showSender && !mine ? STUDY_PEOPLE.find((person) => person.id === from) : undefined;
  return (
    <li className={cn("flex flex-col", mine ? "items-end" : "items-start")}>
      {sender ? <span className="mb-0.5 px-3 text-[12px] text-muted-foreground">{sender.name}</span> : null}
      <span
        className={cn(
          "max-w-[78%] rounded-[20px] px-3.5 py-2 text-[15px] leading-snug",
          mine ? "rounded-br-md bg-primary text-primary-foreground" : "rounded-bl-md bg-card"
        )}
      >
        {text}
      </span>
      <span className="mt-0.5 px-3 text-[11px] text-muted-foreground">{time}</span>
    </li>
  );
}

function MomentCard({ moment }: { moment: StudyMoment }) {
  const { state, dispatch } = useStudy();
  const person = STUDY_PEOPLE.find((item) => item.id === moment.personId)!;
  const given = Boolean(state.kudos[moment.id]);
  return (
    <li aria-label={`${person.name}: ${moment.title}`} className="flex items-center gap-3 rounded-[20px] bg-card p-3">
      <Avatar initials={person.initials} category={person.category} size={40} />
      <div className="min-w-0 flex-1">
        <div className="type-item truncate text-[15px]">
          {person.name} · {moment.title}
        </div>
        <div className="truncate text-[13px] text-muted-foreground">
          {moment.detail} · {moment.ago}
        </div>
      </div>
      <button
        type="button"
        aria-label={`Cheer ${person.name}`}
        aria-pressed={given}
        onClick={() => dispatch({ type: "toggle-kudos", id: moment.id })}
        className={cn(
          "mx-press inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3 text-[14px] font-semibold",
          given ? "bg-primary text-primary-foreground" : "bg-muted"
        )}
      >
        {given ? "Cheered" : "Cheer"}
        <span className="tabular-nums opacity-80">{kudosCount(state, moment)}</span>
      </button>
    </li>
  );
}
