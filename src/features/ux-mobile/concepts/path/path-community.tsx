"use client";

import { Trophy } from "lucide-react";
import { ChallengeList, formatNumber, ProfileButton } from "@/features/ux-mobile/kit/blocks";
import { SegmentBar } from "@/features/ux-mobile/kit/charts";
import { categoryInk } from "@/features/ux-mobile/kit/color";
import { useMobileNav } from "@/features/ux-mobile/kit/nav-context";
import { Avatar, Chip, ChipRow, ListGroup, ListRow, Section } from "@/features/ux-mobile/kit/primitives";
import { Screen } from "@/features/ux-mobile/kit/screen";
import { formatDate } from "@/features/ux-mobile/format";
import { questProgress, seasonStandings, STUDY_PARTNER } from "@/features/ux-mobile/model";
import { STUDY_QUEST, STUDY_SEASON, STUDY_USER } from "@/features/ux-mobile/seed";
import { useStudy } from "@/features/ux-mobile/study-state";

export function PathCommunity() {
  const { state } = useStudy();
  const nav = useMobileNav();
  const quest = questProgress(state);
  const you = seasonStandings(state).find((row) => row.id === "you")!;
  const partnerColor = categoryInk(STUDY_PARTNER.category);
  const left = Math.max(0, quest.target - quest.total);

  return (
    <Screen title="Community" large trailing={<ProfileButton />}>
      <Section title="Friends quest">
        <div className="mx-4 rounded-[24px] bg-card p-4" role="group" aria-label="Friends quest with Maya">
          <div className="flex items-center gap-3">
            <span className="flex -space-x-2">
              <Avatar initials={STUDY_USER.initials} ring />
              <Avatar initials={STUDY_PARTNER.initials} category={STUDY_PARTNER.category} ring />
            </span>
            <div className="min-w-0 flex-1">
              <div className="type-item text-[16px]">{STUDY_QUEST.title}</div>
              <div className="text-[13px] text-muted-foreground">With Maya · ends {formatDate(quest.endsOn, "EEEE")}</div>
            </div>
          </div>
          <SegmentBar
            className="mt-4"
            height={14}
            label={`${quest.total} of ${quest.target} sessions together`}
            segments={[
              { key: "you", value: quest.you, color: "var(--primary)" },
              { key: "partner", value: quest.partner, color: partnerColor },
              { key: "left", value: left, color: "transparent" },
            ]}
          />
          <div className="mt-2 flex justify-between text-[13px] tabular-nums">
            <span>
              You {quest.you} · <span style={{ color: partnerColor }}>Maya {quest.partner}</span>
            </span>
            <span className="text-muted-foreground">{left > 0 ? `${left} to go` : "Quest complete"}</span>
          </div>
          <ChipRow className="-mx-4 mt-3">
            {STUDY_QUEST.nudges.map((nudge) => (
              <Chip key={nudge} onClick={() => nav.toast(`Sent to Maya: “${nudge}”`)}>
                {nudge}
              </Chip>
            ))}
          </ChipRow>
        </div>
      </Section>

      <Section title={STUDY_SEASON.title}>
        <ListGroup>
          <ListRow
            leading={
              <span className="grid size-10 place-items-center rounded-full bg-muted">
                <Trophy className="size-5" aria-hidden />
              </span>
            }
            title={`You're #${you.rank}`}
            subtitle={`${formatNumber(you.value)} XP · ends ${formatDate(STUDY_SEASON.endsOn, "MMM d")}`}
            onPress={() => nav.push("leaderboard")}
          />
        </ListGroup>
      </Section>

      <Section title="Challenges">
        <ChallengeList />
      </Section>
    </Screen>
  );
}
