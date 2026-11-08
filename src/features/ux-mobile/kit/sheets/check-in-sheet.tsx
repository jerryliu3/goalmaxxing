"use client";

import { useState } from "react";
import { CalendarClock, Info, Sparkles } from "lucide-react";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Ring } from "@/features/ux-mobile/kit/charts";
import { useMobileNav } from "@/features/ux-mobile/kit/nav-context";
import { GoalGlyph, HoldComplete, ListGroup, ListRow, SecondaryButton } from "@/features/ux-mobile/kit/primitives";
import { Sheet } from "@/features/ux-mobile/kit/sheet";
import { coachBriefing } from "@/features/ux-mobile/kit/sheets/coach-sheet";
import { dayPhrase, formatDate, formatTime, placementLabel } from "@/features/ux-mobile/format";
import {
  busiestDay,
  CHECK_IN_RANGE,
  checkInRecap,
  slippedSessions,
  todaySessions,
} from "@/features/ux-mobile/model";
import { useStudy } from "@/features/ux-mobile/study-state";

export function CheckInSheet() {
  const [section, setSection] = useState<"recap" | "next">("recap");
  return (
    <Sheet
      title="Daily check-in"
      subtitle={`Since ${formatDate(CHECK_IN_RANGE.from, "EEEE")}`}
      detents={["medium", "large"]}
      headerAccessory={
        <div className="px-5 pb-3">
          <SegmentedControl
            label="Check-in section"
            options={[
              { value: "recap", label: "Recap" },
              { value: "next", label: "Next" },
            ]}
            value={section}
            onChange={setSection}
            className="w-full"
          />
        </div>
      }
    >
      {section === "recap" ? <CheckInRecap /> : <CheckInNext />}
    </Sheet>
  );
}

function CheckInRecap() {
  const { state } = useStudy();
  const recap = checkInRecap(state);
  const missed = recap.sessions.filter((session) => !session.done);
  return (
    <div className="space-y-4 pt-1">
      <div className="flex items-center gap-4">
        <Ring value={recap.done} target={recap.planned} size={68} stroke={8} label={`${recap.done} of ${recap.planned} done`}>
          <span className="type-stat text-[17px] tabular-nums">
            {recap.done}/{recap.planned}
          </span>
        </Ring>
        <p className="text-[15px] leading-snug">
          {missed.length === 0
            ? "Everything you planned got done."
            : `${recap.done} of ${recap.planned} done. ${missed.map((session) => session.goal.title).join(" and ")} slipped.`}
        </p>
      </div>
      <ListGroup className="mx-0 bg-muted/50">
        {recap.sessions.map((session) => (
          <ListRow
            key={session.id}
            leading={<GoalGlyph goal={session.goal} size={34} />}
            title={session.goal.title}
            subtitle={placementLabel(session.movedFrom ?? session)}
            trailing={<HoldComplete session={session} size="sm" />}
          />
        ))}
      </ListGroup>
      <p className="text-[13px] text-muted-foreground">Hold to mark a missed session done. Moving it happens in recovery.</p>
    </div>
  );
}

function CheckInNext() {
  const { state } = useStudy();
  const nav = useMobileNav();
  const open = todaySessions(state).filter((session) => !session.done && session.draft !== "let-go");
  const slipped = slippedSessions(state);
  const busy = busiestDay(state);
  return (
    <div className="space-y-4 pt-1">
      <div className="rounded-[20px] bg-muted/60 p-4">
        <div className="mb-1.5 flex items-center gap-1.5 text-[13px] text-muted-foreground">
          <Sparkles className="size-3.5" aria-hidden /> Coach
        </div>
        <p className="text-[15px] leading-relaxed">{coachBriefing(state)}</p>
      </div>
      <ListGroup className="mx-0 bg-muted/50">
        {open.map((session) => (
          <ListRow
            key={session.id}
            leading={<GoalGlyph goal={session.goal} size={34} />}
            title={session.goal.title}
            subtitle={`Today · ${formatTime(session.time)}`}
            trailing={<HoldComplete session={session} size="sm" />}
          />
        ))}
        {slipped.map((session) => (
          <ListRow
            key={session.id}
            leading={
              <span className="inline-flex size-[34px] items-center justify-center rounded-[30%] bg-warning-fill text-warning">
                <CalendarClock className="size-4" aria-hidden />
              </span>
            }
            title={`Recover ${session.goal.title}`}
            subtitle={`Slipped ${dayPhrase(session.date)} · a time is open`}
            onPress={() => nav.openSheet("recovery")}
          />
        ))}
        {busy.count > 0 ? (
          <ListRow
            leading={
              <span className="inline-flex size-[34px] items-center justify-center rounded-[30%] bg-muted text-muted-foreground">
                <Info className="size-4" aria-hidden />
              </span>
            }
            title={`${formatDate(busy.date, "EEEE")} is your busiest day`}
            subtitle={`${busy.count} sessions planned`}
          />
        ) : null}
      </ListGroup>
      <SecondaryButton className="w-full" onClick={() => nav.openSheet("coach", { q: "How should I plan tomorrow?" })}>
        <Sparkles className="size-4" aria-hidden /> Ask coach
      </SecondaryButton>
    </div>
  );
}
