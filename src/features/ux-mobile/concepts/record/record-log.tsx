"use client";

import { useEffect, useState } from "react";
import { Pause, Play } from "lucide-react";
import { ToggleSwitch } from "@/components/ui/toggle-switch";
import { formatNumber, sessionTiming } from "@/features/ux-mobile/kit/blocks";
import { useMobileNav } from "@/features/ux-mobile/kit/nav-context";
import {
  GoalGlyph,
  HoldComplete,
  ListGroup,
  ListRow,
  PrimaryButton,
  SecondaryButton,
} from "@/features/ux-mobile/kit/primitives";
import { Screen } from "@/features/ux-mobile/kit/screen";
import { EFFORT_XP, goalWeek, isSessionDone, todaySessions, type SessionView } from "@/features/ux-mobile/model";
import { useStudy } from "@/features/ux-mobile/study-state";

function clock(seconds: number) {
  return `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
}

/**
 * Record's full-screen log: pick today's session, optionally time it, hold to
 * finish, then a summary that shares nothing unless you switch it on.
 */
export function LogFlow() {
  const { state } = useStudy();
  const [pickedId, setPickedId] = useState<string | null>(null);
  const [seconds, setSeconds] = useState(0);
  const [running, setRunning] = useState(false);
  const picked = pickedId ? todaySessions(state).find((session) => session.id === pickedId) ?? null : null;
  const done = picked ? isSessionDone(state, picked.id) : false;
  const ticking = running && !done;

  useEffect(() => {
    if (!ticking) return;
    const timer = window.setInterval(() => setSeconds((value) => value + 1), 1000);
    return () => window.clearInterval(timer);
  }, [ticking]);

  if (!picked) return <PickStep onPick={setPickedId} />;
  if (done) return <SummaryStep session={picked} seconds={seconds} />;
  return (
    <Screen title="Log" footer={<p className="text-center text-[13px] text-muted-foreground">Timing is optional.</p>}>
      <div className="flex flex-col items-center px-6 pt-6 text-center">
        <GoalGlyph goal={picked.goal} size={72} />
        <div className="type-heading mt-3 text-[24px]">{picked.goal.title}</div>
        <div className="text-[14px] text-muted-foreground">{sessionTiming(picked)}</div>
        <div className="type-figure mt-8 text-[64px] leading-none tabular-nums" role="timer" aria-label="Elapsed">
          {clock(seconds)}
        </div>
        <SecondaryButton className="mt-4" onClick={() => setRunning(!running)}>
          {running ? <Pause className="size-4" aria-hidden /> : <Play className="size-4" aria-hidden />}
          {running ? "Pause" : seconds > 0 ? "Resume" : "Start timer"}
        </SecondaryButton>
        <div className="mt-10 flex flex-col items-center gap-2">
          <HoldComplete session={picked} size="lg" />
          <span className="text-[14px] text-muted-foreground">Hold to finish</span>
        </div>
      </div>
    </Screen>
  );
}

function PickStep({ onPick }: { onPick: (id: string) => void }) {
  const { state } = useStudy();
  const open = todaySessions(state).filter((session) => !session.done && session.draft !== "let-go");
  return (
    <Screen title="Log a session">
      {open.length > 0 ? (
        <>
          <p className="px-4 pt-1 text-[15px] text-muted-foreground">What are you doing now?</p>
          <ListGroup className="mt-3">
            {open.map((session) => (
              <ListRow
                key={session.id}
                leading={<GoalGlyph goal={session.goal} size={44} />}
                title={session.goal.title}
                subtitle={sessionTiming(session)}
                onPress={() => onPick(session.id)}
              />
            ))}
          </ListGroup>
        </>
      ) : (
        <p className="px-4 pt-4 text-[16px]">Everything planned today is done.</p>
      )}
    </Screen>
  );
}

function SummaryStep({ session, seconds }: { session: SessionView; seconds: number }) {
  const { state } = useStudy();
  const nav = useMobileNav();
  const [share, setShare] = useState(false);
  const week = goalWeek(state, session.goal.id);
  const stats = [
    { label: "Time", value: seconds > 0 ? clock(seconds) : "Not timed" },
    { label: "This week", value: `${week.done} of ${week.planned}` },
    { label: "XP", value: `+${formatNumber(EFFORT_XP[session.goal.effort])}` },
  ];
  return (
    <Screen
      title="Summary"
      footer={
        <PrimaryButton
          onClick={() => {
            nav.dismiss();
            nav.toast(share ? "Shared to Community" : "Saved to your log");
          }}
        >
          Done
        </PrimaryButton>
      }
    >
      <div className="flex flex-col items-center px-6 pt-4 text-center">
        <GoalGlyph goal={session.goal} size={72} />
        <div className="type-heading mt-3 text-[26px]">{session.goal.title} done</div>
      </div>
      <div className="mx-4 mt-6 grid grid-cols-3 gap-2">
        {stats.map((stat) => (
          <div key={stat.label} className="rounded-[18px] bg-card px-3 py-3 text-center">
            <div className="text-[12px] text-muted-foreground">{stat.label}</div>
            <div className="type-stat text-[18px] tabular-nums">{stat.value}</div>
          </div>
        ))}
      </div>
      <ListGroup className="mt-5">
        <ListRow
          title="Share to Community"
          subtitle="Maya and Sunrise Crew see it in Activity"
          trailing={
            <ToggleSwitch checked={share} onChange={setShare} title="Share to Community">
              <span className="sr-only">Share to Community</span>
            </ToggleSwitch>
          }
        />
      </ListGroup>
    </Screen>
  );
}
