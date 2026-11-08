"use client";

import { cn } from "@/lib/utils";
import { ProfileButton } from "@/features/ux-mobile/kit/blocks";
import { categoryInk } from "@/features/ux-mobile/kit/color";
import { useMobileNav } from "@/features/ux-mobile/kit/nav-context";
import { Avatar, ListGroup, ListRow, PrimaryButton, ProgressBar, Section } from "@/features/ux-mobile/kit/primitives";
import { Screen } from "@/features/ux-mobile/kit/screen";
import { formatDate, WEEK_DATES } from "@/features/ux-mobile/format";
import { dailyCounts, questProgress, STUDY_PARTNER, WEEKDAY_LETTER } from "@/features/ux-mobile/model";
import { STUDY_MOMENTS, STUDY_PEOPLE, STUDY_QUEST, STUDY_USER } from "@/features/ux-mobile/seed";
import { useStudy } from "@/features/ux-mobile/study-state";

const PARTNER = STUDY_PARTNER;

function dayText(you: boolean, partner: boolean) {
  if (you && partner) return "you both showed up";
  if (you) return "just you";
  if (partner) return `just ${PARTNER.name}`;
  return "neither of you";
}

export function ShelvesCommunity() {
  const { state, dispatch } = useStudy();
  const nav = useMobileNav();
  const counts = dailyCounts(state);
  const yours = WEEK_DATES.map((date) => (counts.get(date) ?? 0) > 0);
  const both = yours.filter((active, index) => active && PARTNER.activeDays[index]).length;
  const quest = questProgress(state);
  const cheered = Boolean(state.cheered[PARTNER.id]);
  const ink = categoryInk(PARTNER.category);

  return (
    <Screen title="Community" large trailing={<ProfileButton />}>
      <div className="mx-4 rounded-[24px] bg-card p-5" role="group" aria-label={`Blend with ${PARTNER.name}`}>
        <div className="flex items-center gap-3">
          <span className="flex -space-x-3">
            <Avatar initials={STUDY_USER.initials} size={44} className="ring-2 ring-card" />
            <Avatar initials={PARTNER.initials} category={PARTNER.category} size={44} className="ring-2 ring-card" />
          </span>
          <div>
            <div className="text-[13px] text-muted-foreground">Blend</div>
            <div className="type-item text-[18px]">You and {PARTNER.name}</div>
          </div>
        </div>

        <p className="mt-4 text-[15px]">
          You both showed up on {both} {both === 1 ? "day" : "days"} this week.
        </p>
        <ul className="mt-3 flex justify-between" aria-label="Days this week">
          {WEEK_DATES.map((date, index) => {
            const you = yours[index];
            const partner = PARTNER.activeDays[index];
            return (
              <li
                key={date}
                aria-label={`${formatDate(date, "EEEE")}: ${dayText(you, partner)}`}
                className="flex flex-col items-center gap-1.5 text-[12px] text-muted-foreground"
              >
                <span aria-hidden>{WEEKDAY_LETTER[index]}</span>
                <span aria-hidden className="flex -space-x-1">
                  <span className={cn("size-3.5 rounded-full", you ? "bg-primary" : "bg-muted")} />
                  <span
                    className={cn("size-3.5 rounded-full ring-2 ring-card", !partner && "bg-muted")}
                    style={partner ? { backgroundColor: ink } : undefined}
                  />
                </span>
              </li>
            );
          })}
        </ul>

        <div className="mt-5">
          <div className="flex justify-between gap-3 text-[14px]">
            <span className="font-medium">{STUDY_QUEST.title}</span>
            <span className="tabular-nums text-muted-foreground">
              {quest.total} of {quest.target}
            </span>
          </div>
          <ProgressBar
            value={quest.total}
            target={quest.target}
            label={`${STUDY_QUEST.title}: ${quest.total} of ${quest.target}`}
            className="mt-2"
          />
          <div className="mt-1.5 text-[13px] text-muted-foreground">
            You {quest.you} · {PARTNER.name} {quest.partner} · ends {formatDate(quest.endsOn, "EEEE")}
          </div>
        </div>

        <PrimaryButton
          className="mt-5"
          disabled={cheered}
          onClick={() => {
            dispatch({ type: "cheer", id: PARTNER.id });
            nav.toast(`You cheered ${PARTNER.name}`);
          }}
        >
          {cheered ? "Cheered" : `Cheer ${PARTNER.name}`}
        </PrimaryButton>
        <button
          type="button"
          onClick={() => nav.push("person", { id: PARTNER.id })}
          className="mx-press mt-2 h-11 w-full text-[15px] font-medium"
        >
          See {PARTNER.name}&apos;s week
        </button>
      </div>

      <Section title="Friend activity">
        <ListGroup>
          {STUDY_MOMENTS.map((moment) => {
            const person = STUDY_PEOPLE.find((item) => item.id === moment.personId)!;
            return (
              <ListRow
                key={moment.id}
                leading={<Avatar initials={person.initials} category={person.category} size={40} />}
                title={`${person.name} · ${moment.title}`}
                subtitle={`${moment.detail} · ${moment.ago}`}
                onPress={() => nav.push("person", { id: person.id })}
              />
            );
          })}
        </ListGroup>
      </Section>
    </Screen>
  );
}
