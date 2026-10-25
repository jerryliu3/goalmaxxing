"use client";

import { ChallengeList, ProfileButton } from "@/features/ux-mobile/kit/blocks";
import { useMobileNav } from "@/features/ux-mobile/kit/nav-context";
import { Avatar, ListGroup, ListRow, PrimaryButton, Section } from "@/features/ux-mobile/kit/primitives";
import { Screen } from "@/features/ux-mobile/kit/screen";
import { formatTime } from "@/features/ux-mobile/format";
import { STUDY_PARTNER, todayProgress, todaySessions } from "@/features/ux-mobile/model";
import { STUDY_NOW, STUDY_PEOPLE, STUDY_USER } from "@/features/ux-mobile/seed";
import { useStudy } from "@/features/ux-mobile/study-state";
import {
  railSessions,
  sessionBlock,
  TimeRail,
  type RailBlock,
} from "@/features/ux-mobile/concepts/timeline/timeline-rail";

/** Your day and your partner's side by side on one clock, then the crew. */
export function TimelineCommunity() {
  const { state, dispatch } = useStudy();
  const nav = useMobileNav();
  const partner = STUDY_PARTNER;
  const cheered = Boolean(state.cheered[partner.id]);
  const mine = todayProgress(state);
  const theirsLeft = partner.today.filter((item) => !item.done).length;

  const yours: RailBlock[] = railSessions(todaySessions(state)).map((session) => ({
    ...sessionBlock(session),
    onPress: () => nav.openSheet("session", { id: session.id }),
  }));
  const theirs: RailBlock[] = partner.today.flatMap((item) =>
    item.time
      ? [
          {
            id: `${partner.id}-${item.title}`,
            title: item.title,
            time: item.time,
            category: partner.category,
            done: item.done,
            label: `${item.title}, ${formatTime(item.time)}${item.done ? " · done" : ""}`,
          },
        ]
      : []
  );

  return (
    <Screen title="Community" large trailing={<ProfileButton />}>
      <div className="mx-4 flex items-center gap-3 rounded-[22px] bg-card p-4">
        <span className="flex -space-x-2" aria-hidden>
          <Avatar initials={STUDY_USER.initials} size={36} ring />
          <Avatar initials={partner.initials} category={partner.category} size={36} ring />
        </span>
        <p className="min-w-0 flex-1 text-[15px] leading-snug">
          You have {mine.planned - mine.done} left today. {partner.name} has {theirsLeft}.
        </p>
      </div>
      <div className="px-4 pt-3">
        <PrimaryButton
          disabled={cheered}
          onClick={() => {
            dispatch({ type: "cheer", id: partner.id });
            nav.toast(`You cheered ${partner.name}`);
          }}
        >
          {cheered ? "Cheered" : `Cheer ${partner.name}`}
        </PrimaryButton>
      </div>

      <div className="mt-5">
        <TimeRail
          columns={[
            { key: "you", label: "You", blocks: yours },
            { key: partner.id, label: partner.name, blocks: theirs },
          ]}
          now={STUDY_NOW}
        />
      </div>

      <Section title="Your crew">
        <ListGroup>
          {STUDY_PEOPLE.filter((person) => person.id !== partner.id).map((person) => (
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
