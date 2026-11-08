"use client";

import { useState } from "react";
import { ToggleSwitch } from "@/components/ui/toggle-switch";
import { Ring } from "@/features/ux-mobile/kit/charts";
import { useMobileNav } from "@/features/ux-mobile/kit/nav-context";
import { Avatar, ListGroup, ListRow } from "@/features/ux-mobile/kit/primitives";
import { Sheet } from "@/features/ux-mobile/kit/sheet";
import { levelProgress, records } from "@/features/ux-mobile/model";
import { STUDY_USER } from "@/features/ux-mobile/seed";
import { useStudy } from "@/features/ux-mobile/study-state";

export function ProfileSheet() {
  const { state } = useStudy();
  const nav = useMobileNav();
  const level = levelProgress(state);
  const stats = records(state);
  const [autoShow, setAutoShow] = useState(true);
  return (
    <Sheet title={STUDY_USER.name} subtitle={`@${STUDY_USER.handle}`}>
      <div className="flex items-center gap-4 pt-1">
        <Avatar initials={STUDY_USER.initials} size={64} />
        <div className="min-w-0 flex-1">
          <div className="type-heading text-[18px]">Level {level.level}</div>
          <div className="text-[13px] text-muted-foreground">
            {(level.target - level.value).toLocaleString()} XP to level {level.level + 1}
          </div>
        </div>
        <Ring value={level.value} target={level.target} size={56} stroke={6} label={`Level ${level.level} progress`} />
      </div>
      <div className="mt-5 grid grid-cols-3 gap-2 text-center">
        {[
          { label: "Sessions", value: stats.lifetimeSessions.toLocaleString() },
          { label: "Best streak", value: `${stats.bestStreakDays}d` },
          { label: "Finished", value: stats.goalsFinished },
        ].map((stat) => (
          <div key={stat.label} className="rounded-[16px] bg-muted/60 px-2 py-3">
            <div className="type-stat text-[20px] tabular-nums">{stat.value}</div>
            <div className="text-[12px] text-muted-foreground">{stat.label}</div>
          </div>
        ))}
      </div>
      <div className="mt-6 text-[13px] text-muted-foreground">Check-in</div>
      <ListGroup className="mx-0 mt-1.5 bg-muted/50">
        <ListRow title="Replay today's check-in" onPress={() => nav.openSheet("check-in")} />
        <ListRow
          title="Show on first open"
          subtitle="One prompt a day, never dimmed"
          trailing={
            <ToggleSwitch checked={autoShow} onChange={setAutoShow} title="Show check-in on first open">
              <span className="sr-only">Show check-in on first open</span>
            </ToggleSwitch>
          }
        />
      </ListGroup>
      <div className="mt-5 text-[13px] text-muted-foreground">Sharing</div>
      <ListGroup className="mx-0 mt-1.5 bg-muted/50">
        <ListRow title="Public profile" subtitle="Off · you choose what to share" />
        <ListRow title="Kudos and cheers" subtitle="Friends and your team" />
      </ListGroup>
    </Sheet>
  );
}
