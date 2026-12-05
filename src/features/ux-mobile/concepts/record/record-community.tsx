"use client";

import { useState } from "react";
import { ThumbsUp } from "lucide-react";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { cn } from "@/lib/utils";
import { ChallengeList, ProfileButton } from "@/features/ux-mobile/kit/blocks";
import { useMobileNav } from "@/features/ux-mobile/kit/nav-context";
import { Avatar } from "@/features/ux-mobile/kit/primitives";
import { Screen } from "@/features/ux-mobile/kit/screen";
import { kudosCount } from "@/features/ux-mobile/model";
import { STUDY_MOMENTS, STUDY_PEOPLE, STUDY_TEAM, type StudyMoment } from "@/features/ux-mobile/seed";
import { useStudy } from "@/features/ux-mobile/study-state";

const SEGMENTS = [
  { value: "activity", label: "Activity" },
  { value: "challenges", label: "Challenges" },
] as const;

export function RecordCommunity() {
  const [segment, setSegment] = useState<(typeof SEGMENTS)[number]["value"]>("activity");
  return (
    <Screen title="Community" large trailing={<ProfileButton />}>
      <div className="px-4">
        <SegmentedControl label="Community view" options={SEGMENTS} value={segment} onChange={setSegment} className="w-full" />
      </div>
      {segment === "activity" ? (
        <>
          <p className="px-4 pt-3 text-[13px] text-muted-foreground">Maya and {STUDY_TEAM.name} · last 7 days</p>
          <div className="mt-2 space-y-3">
            {STUDY_MOMENTS.map((moment) => (
              <MomentCard key={moment.id} moment={moment} />
            ))}
          </div>
          <p className="px-4 py-6 text-center text-[14px] text-muted-foreground">You&apos;re all caught up.</p>
        </>
      ) : (
        <div className="mt-4">
          <ChallengeList />
        </div>
      )}
    </Screen>
  );
}

function MomentCard({ moment }: { moment: StudyMoment }) {
  const { state, dispatch } = useStudy();
  const nav = useMobileNav();
  const person = STUDY_PEOPLE.find((item) => item.id === moment.personId)!;
  const given = Boolean(state.kudos[moment.id]);
  const count = kudosCount(state, moment);
  return (
    <article aria-label={`${person.name}: ${moment.title}`} className="mx-4 rounded-[24px] bg-card p-4">
      <button
        type="button"
        onClick={() => nav.push("person", { id: person.id })}
        className="mx-press flex items-center gap-2.5 text-left"
      >
        <Avatar initials={person.initials} category={person.category} size={36} />
        <span>
          <span className="block text-[15px] font-semibold">{person.name}</span>
          <span className="block text-[12px] text-muted-foreground">{moment.ago}</span>
        </span>
      </button>
      <div className="type-heading mt-3 text-[20px]">{moment.title}</div>
      <div className="text-[14px] text-muted-foreground">{moment.detail}</div>
      <div className="mt-3 flex items-center justify-between border-t border-border pt-2.5">
        <span className="text-[13px] tabular-nums text-muted-foreground">
          {count} {count === 1 ? "kudo" : "kudos"}
        </span>
        <button
          type="button"
          aria-pressed={given}
          onClick={() => dispatch({ type: "toggle-kudos", id: moment.id })}
          className={cn(
            "mx-press inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-[14px] font-semibold",
            given ? "bg-primary text-primary-foreground" : "bg-muted"
          )}
        >
          <ThumbsUp className="size-4" aria-hidden />
          Kudos
        </button>
      </div>
    </article>
  );
}
