"use client";

import { ChallengeList, ProfileButton, SeasonList } from "@/features/ux-mobile/kit/blocks";
import { Ring } from "@/features/ux-mobile/kit/charts";
import { categoryInk } from "@/features/ux-mobile/kit/color";
import { useMobileNav } from "@/features/ux-mobile/kit/nav-context";
import { ProgressBar, Section, SnapRow } from "@/features/ux-mobile/kit/primitives";
import { Screen } from "@/features/ux-mobile/kit/screen";
import { teamProgress, weekProgress } from "@/features/ux-mobile/model";
import { STUDY_PEOPLE, STUDY_TEAM, STUDY_USER } from "@/features/ux-mobile/seed";
import { useStudy } from "@/features/ux-mobile/study-state";

export function DialsCommunity() {
  const { state } = useStudy();
  const nav = useMobileNav();
  const team = teamProgress(state);
  const week = weekProgress(state);
  return (
    <Screen title="Community" large trailing={<ProfileButton />}>
      <Section title={STUDY_TEAM.name}>
        <div className="mx-4 rounded-[24px] bg-card py-4">
          <div className="px-4">
            <div className="flex items-baseline justify-between gap-3">
              <span className="type-item text-[16px]">Team target</span>
              <span className="text-[15px] tabular-nums">
                {team.total} of {team.target}
              </span>
            </div>
            <ProgressBar value={team.total} target={team.target} label="Team target progress" className="mt-2" />
          </div>
          <SnapRow label="Team members" className="mt-4">
            <MemberDial
              name="You"
              initials={STUDY_USER.initials}
              done={week.done}
              planned={week.planned}
              onPress={() => nav.push("dial", { kind: "week" })}
            />
            {STUDY_PEOPLE.map((person) => (
              <MemberDial
                key={person.id}
                name={person.name}
                initials={person.initials}
                color={categoryInk(person.category)}
                done={person.weekDone}
                planned={person.weekPlanned}
                onPress={() => nav.push("person", { id: person.id })}
              />
            ))}
          </SnapRow>
        </div>
      </Section>

      <Section title="Challenges">
        <ChallengeList />
      </Section>

      <Section title="Leaderboard" action={{ label: "See all", onPress: () => nav.push("leaderboard") }}>
        <SeasonList limit={5} />
      </Section>
    </Screen>
  );
}

function MemberDial({
  name,
  initials,
  color,
  done,
  planned,
  onPress,
}: {
  name: string;
  initials: string;
  color?: string;
  done: number;
  planned: number;
  onPress: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={`${name}, ${done} of ${planned} this week`}
      onClick={onPress}
      className="mx-press flex w-[72px] flex-col items-center gap-1.5"
    >
      <Ring value={done} target={planned} size={60} stroke={6} color={color} label={`${name} this week`}>
        <span className="text-[14px] font-semibold">{initials}</span>
      </Ring>
      <span className="text-[13px] leading-none">{name}</span>
      <span className="text-[12px] leading-none tabular-nums text-muted-foreground">
        {done}/{planned}
      </span>
    </button>
  );
}
