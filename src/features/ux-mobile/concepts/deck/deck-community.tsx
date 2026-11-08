"use client";

import { useState } from "react";
import { Heart, X } from "lucide-react";
import { ChallengeList, ProfileButton } from "@/features/ux-mobile/kit/blocks";
import { categoryTile } from "@/features/ux-mobile/kit/color";
import { useMobileNav } from "@/features/ux-mobile/kit/nav-context";
import { Avatar, IconButton, ListGroup, ListRow, SecondaryButton, Section } from "@/features/ux-mobile/kit/primitives";
import { Screen } from "@/features/ux-mobile/kit/screen";
import { kudosCount } from "@/features/ux-mobile/model";
import { STUDY_MOMENTS, STUDY_PEOPLE, type StudyMoment } from "@/features/ux-mobile/seed";
import { useStudy } from "@/features/ux-mobile/study-state";
import { SwipeDeck, type DeckCard } from "@/features/ux-mobile/concepts/deck/deck-swipe";

function personOf(moment: StudyMoment) {
  return STUDY_PEOPLE.find((person) => person.id === moment.personId)!;
}

function MomentCard({ moment }: { moment: StudyMoment }) {
  const { state } = useStudy();
  const person = personOf(moment);
  const cheers = kudosCount(state, moment);
  return (
    <div
      className="flex h-full flex-col rounded-[28px] p-6 shadow-[0_14px_40px_rgb(0_0_0/0.14)]"
      style={categoryTile(person.category)}
    >
      <div className="flex items-center gap-3">
        <Avatar initials={person.initials} size={44} />
        <div className="min-w-0">
          <div className="type-item text-[17px]">{person.name}</div>
          <div className="text-[13px] opacity-75">{moment.ago}</div>
        </div>
      </div>
      <div className="type-title mt-auto text-[40px] leading-[1.02]">{moment.title}</div>
      <p className="mt-2 text-[16px] opacity-85">{moment.detail}</p>
      <div className="mt-5 text-[13px] font-medium opacity-75">
        {cheers} {cheers === 1 ? "cheer" : "cheers"}
      </div>
    </div>
  );
}

function CaughtUp({ onReplay }: { onReplay: () => void }) {
  return (
    <section aria-label="Caught up" className="flex h-full flex-col items-center justify-center rounded-[28px] bg-card p-6 text-center">
      <div className="type-title text-[30px] leading-tight">All caught up</div>
      <p className="mt-2 text-[15px] text-muted-foreground">New moments from your people land here.</p>
      <SecondaryButton className="mt-5" onClick={onReplay}>
        See them again
      </SecondaryButton>
    </section>
  );
}

/** Your people's moments as a deck: right cheers, left moves on. */
export function DeckCommunity() {
  const { state, dispatch } = useStudy();
  const nav = useMobileNav();
  const [handled, setHandled] = useState<string[]>([]);
  const settle = (id: string) => setHandled((current) => [...current, id]);
  const restore = (id: string) => setHandled((current) => current.filter((item) => item !== id));

  const cards: DeckCard[] = STUDY_MOMENTS.filter((moment) => !handled.includes(moment.id)).map((moment) => {
    const person = personOf(moment);
    return {
      id: moment.id,
      label: `${person.name}: ${moment.title}`,
      content: <MomentCard moment={moment} />,
      right: {
        label: "Cheer",
        run: () => {
          const fresh = !state.kudos[moment.id];
          if (fresh) dispatch({ type: "toggle-kudos", id: moment.id });
          settle(moment.id);
          nav.toast(`You cheered ${person.name}`, () => {
            if (fresh) dispatch({ type: "toggle-kudos", id: moment.id });
            restore(moment.id);
          });
        },
      },
      left: { label: "Skip", run: () => settle(moment.id) },
    };
  });

  return (
    <Screen title="Community" large trailing={<ProfileButton />}>
      <SwipeDeck
        className="mt-2"
        label="Moments"
        cards={cards}
        empty={<CaughtUp onReplay={() => setHandled([])} />}
        controls={(fling) => (
          <>
            <IconButton label="Skip" variant="tinted" className="size-14" onClick={() => fling("left")}>
              <X className="size-6" />
            </IconButton>
            <IconButton label="Cheer" variant="primary" className="size-16" onClick={() => fling("right")}>
              <Heart className="size-7" />
            </IconButton>
          </>
        )}
      />
      <Section title="Your people">
        <ListGroup>
          {STUDY_PEOPLE.map((person) => (
            <ListRow
              key={person.id}
              leading={<Avatar initials={person.initials} category={person.category} size={36} />}
              title={person.name}
              subtitle={`${person.weekDone} of ${person.weekPlanned} this week`}
              onPress={() => nav.push("person", { id: person.id })}
            />
          ))}
        </ListGroup>
      </Section>
      <Section title="Challenges">
        <ChallengeList />
      </Section>
    </Screen>
  );
}
