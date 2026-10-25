"use client";

import { useState } from "react";
import { ReviewRow, SessionRow } from "@/features/ux-mobile/kit/blocks";
import { Bars, Ring } from "@/features/ux-mobile/kit/charts";
import { ListGroup, Section, Stat } from "@/features/ux-mobile/kit/primitives";
import { Screen } from "@/features/ux-mobile/kit/screen";
import { formatDate } from "@/features/ux-mobile/format";
import { dayTotals, todayProgress, todaySessions, WEEKDAY_LETTER, weekProgress } from "@/features/ux-mobile/model";
import { STUDY_TODAY } from "@/features/ux-mobile/seed";
import { useStudy } from "@/features/ux-mobile/study-state";

/** The Today tile, opened: the ring stays on top, and the sessions are a plain list under it. */
export function BentoTodayScreen() {
  const { state } = useStudy();
  const today = todayProgress(state);
  const sessions = todaySessions(state);
  return (
    <Screen title="Today">
      <div className="flex flex-col items-center pt-2">
        <Ring value={today.done} target={today.planned} size={168} stroke={16} label={`${today.done} of ${today.planned} today`}>
          <span className="type-stat text-[40px] leading-none tabular-nums">{today.done}</span>
          <span className="text-[14px] text-muted-foreground">of {today.planned} done</span>
        </Ring>
      </div>
      <ListGroup className="mt-6 empty:hidden">
        <ReviewRow />
      </ListGroup>
      <Section title={formatDate(STUDY_TODAY, "EEEE, MMM d")}>
        <ListGroup>
          {sessions.map((session) => (
            <SessionRow key={session.id} session={session} />
          ))}
        </ListGroup>
      </Section>
    </Screen>
  );
}

/** The week tile, opened: tap a day's bar to list that day. */
export function BentoWeekScreen() {
  const { state } = useStudy();
  const week = weekProgress(state);
  const days = dayTotals(state);
  const [selected, setSelected] = useState(STUDY_TODAY);
  const day = days.find((item) => item.date === selected) ?? days[0];

  return (
    <Screen title="This week">
      <div className="flex gap-8 px-4 pt-1">
        <Stat label="Done" value={week.done} />
        <Stat label="Planned" value={week.planned} />
      </div>
      <Bars
        data={days.map((item, index) => ({
          key: item.date,
          label: WEEKDAY_LETTER[index],
          value: item.done,
          target: item.planned,
          ariaLabel: `${formatDate(item.date, "EEEE")}: ${item.done} of ${item.planned}`,
        }))}
        selected={selected}
        onSelect={setSelected}
        height={150}
        className="mt-5 px-4"
      />
      <Section title={formatDate(day.date, "EEEE")}>
        {day.sessions.length > 0 ? (
          <ListGroup>
            {day.sessions.map((session) => (
              <SessionRow key={session.id} session={session} />
            ))}
          </ListGroup>
        ) : (
          <p className="px-4 text-[15px] text-muted-foreground">Nothing planned.</p>
        )}
      </Section>
    </Screen>
  );
}
