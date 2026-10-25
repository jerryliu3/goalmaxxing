"use client";

import { Check, Users } from "lucide-react";
import { ChallengeList, ProfileButton } from "@/features/ux-mobile/kit/blocks";
import { Ring } from "@/features/ux-mobile/kit/charts";
import { categoryInk } from "@/features/ux-mobile/kit/color";
import { useMobileNav } from "@/features/ux-mobile/kit/nav-context";
import { Avatar, ProgressBar, Tile } from "@/features/ux-mobile/kit/primitives";
import { Screen } from "@/features/ux-mobile/kit/screen";
import { challenges, teamProgress } from "@/features/ux-mobile/model";
import { STUDY_PEOPLE, STUDY_TEAM } from "@/features/ux-mobile/seed";
import { useStudy } from "@/features/ux-mobile/study-state";

/** Sharing: one tile per person with their week ring, then the crew and your challenges. */
export function BentoSharing() {
  const { state } = useStudy();
  const nav = useMobileNav();
  const team = teamProgress(state);
  const joined = challenges(state).filter((challenge) => challenge.joined);
  const lead = joined[0];

  return (
    <Screen title="Sharing" large trailing={<ProfileButton />}>
      <div className="mx-4 mt-2 grid grid-cols-2 gap-3">
        {STUDY_PEOPLE.map((person) => {
          const latest = person.today.find((item) => item.done) ?? person.today[0];
          return (
            <Tile
              key={person.id}
              label={`${person.name}: ${person.weekDone} of ${person.weekPlanned} this week`}
              onPress={() => nav.push("person", { id: person.id })}
              className="h-[164px] bg-card p-4"
            >
              <div className="flex h-full flex-col">
                <Ring
                  value={person.weekDone}
                  target={person.weekPlanned}
                  size={60}
                  stroke={6}
                  color={categoryInk(person.category)}
                  label={`${person.name}'s week`}
                >
                  <Avatar initials={person.initials} category={person.category} size={40} />
                </Ring>
                <div className="type-item mt-2 text-[16px]">{person.name}</div>
                <div className="text-[12px] text-muted-foreground">
                  {person.weekDone} of {person.weekPlanned} this week
                </div>
                <div className="mt-auto flex items-center gap-1 truncate text-[12px]">
                  {latest ? (
                    <>
                      {latest.done ? <Check className="size-3.5 shrink-0" aria-hidden /> : null}
                      <span className="truncate">{latest.title}</span>
                    </>
                  ) : (
                    <span className="text-muted-foreground">Rest day</span>
                  )}
                </div>
              </div>
            </Tile>
          );
        })}

        <Tile label={`${STUDY_TEAM.name}: ${team.total} of ${team.target}`} className="col-span-2 bg-card p-4">
          <div className="flex items-center gap-2 text-[15px] font-semibold">
            <Users className="size-4" aria-hidden />
            {STUDY_TEAM.name}
          </div>
          <div className="type-stat mt-1 text-[26px] leading-none tabular-nums">
            {team.total}
            <span className="text-[15px] text-muted-foreground"> of {team.target} this week</span>
          </div>
          <ProgressBar value={team.total} target={team.target} label={`${STUDY_TEAM.name} this week`} className="mt-3" />
          <div className="mt-1.5 text-[12px] text-muted-foreground">You added {team.you}.</div>
        </Tile>

        {lead ? (
          <Tile
            label={`Challenges: ${joined.length} joined`}
            onPress={() => nav.push("challenges")}
            className="col-span-2 bg-card p-4"
          >
            <div className="text-[15px] font-semibold">Challenges · {joined.length} joined</div>
            <div className="mt-1 text-[13px] text-muted-foreground">
              {lead.title}: {lead.progress} of {lead.target}
            </div>
            <ProgressBar value={lead.progress} target={lead.target} label={`${lead.title} progress`} className="mt-3" />
          </Tile>
        ) : null}
      </div>
    </Screen>
  );
}

export function BentoChallengesScreen() {
  return (
    <Screen title="Challenges">
      <ChallengeList />
    </Screen>
  );
}
