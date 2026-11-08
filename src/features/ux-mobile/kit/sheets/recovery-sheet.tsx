"use client";

import { useState } from "react";
import { Undo2 } from "lucide-react";
import { ToggleSwitch } from "@/components/ui/toggle-switch";
import { useMobileNav } from "@/features/ux-mobile/kit/nav-context";
import { Chip, GoalGlyph, PrimaryButton, SecondaryButton } from "@/features/ux-mobile/kit/primitives";
import { Sheet, useSheet } from "@/features/ux-mobile/kit/sheet";
import { placementLabel } from "@/features/ux-mobile/format";
import { draftCount, recoveryOptions, weekSessions, type SessionView } from "@/features/ux-mobile/model";
import { STUDY_TODAY } from "@/features/ux-mobile/seed";
import { useStudy } from "@/features/ux-mobile/study-state";

export function RecoverySheet() {
  const { state } = useStudy();
  const [autoRebalance, setAutoRebalance] = useState(false);
  const items = weekSessions(state).filter(
    (session) => (session.movedFrom?.date ?? session.date) < STUDY_TODAY && (session.status === "missed" || session.draft !== null)
  );
  return (
    <Sheet
      title="Recovery"
      subtitle={items.length ? `${items.length} slipped this week` : "Nothing slipped this week"}
      detents={["medium", "large"]}
      footer={<RecoveryFooter />}
    >
      <div className="space-y-3 pt-1">
        {items.map((session) => (
          <RecoveryItem key={session.id} session={session} />
        ))}
        <div className="flex items-center justify-between gap-3 rounded-[18px] bg-muted/50 px-4 py-3">
          <div className="min-w-0">
            <div className="text-[15px]">Auto-rebalance</div>
            <div className="text-[13px] text-muted-foreground">
              {autoRebalance ? "Later sessions may shift to make room" : "Only the missed session moves"}
            </div>
          </div>
          <ToggleSwitch checked={autoRebalance} onChange={setAutoRebalance} title="Auto-rebalance">
            <span className="sr-only">Auto-rebalance</span>
          </ToggleSwitch>
        </div>
        <p className="text-[13px] text-muted-foreground">Misses from past weeks are history, not debt. They do not show here.</p>
      </div>
    </Sheet>
  );
}

function RecoveryItem({ session }: { session: SessionView }) {
  const { dispatch } = useStudy();
  const options = recoveryOptions(session.id);
  const origin = session.movedFrom ?? session;
  return (
    <div className="rounded-[20px] border border-border p-4">
      <div className="flex items-center gap-3">
        <GoalGlyph goal={session.goal} size={38} />
        <div className="min-w-0 flex-1">
          <div className="type-item text-[16px]">{session.goal.title}</div>
          <div className="text-[13px] text-muted-foreground">Slipped {placementLabel(origin)}</div>
        </div>
      </div>
      {session.draft ? (
        <div className="mt-3 flex items-center justify-between gap-2 rounded-[14px] bg-selection px-3 py-2 text-selection-foreground">
          <span className="text-[14px] font-medium">
            {session.draft === "let-go" ? "Letting this one go" : `Moving to ${placementLabel(session)}`}
          </span>
          <button
            type="button"
            onClick={() => dispatch({ type: "unstage", id: session.id })}
            className="mx-press inline-flex items-center gap-1 text-[14px]"
          >
            <Undo2 className="size-4" aria-hidden /> Undo
          </button>
        </div>
      ) : (
        <div className="mt-3 space-y-2">
          {options[0] ? (
            <button
              type="button"
              onClick={() => dispatch({ type: "stage-move", id: session.id, placement: options[0] })}
              className="mx-press flex w-full items-center justify-between rounded-[14px] bg-primary px-4 py-3 text-left text-primary-foreground"
            >
              <span className="text-[15px] font-semibold">{placementLabel(options[0])}</span>
              <span className="text-[13px] opacity-80">Suggested</span>
            </button>
          ) : null}
          <div className="flex flex-wrap gap-2">
            {options.slice(1).map((option) => (
              <Chip
                key={`${option.date}-${option.time}`}
                onClick={() => dispatch({ type: "stage-move", id: session.id, placement: option })}
              >
                {placementLabel(option)}
              </Chip>
            ))}
            <Chip onClick={() => dispatch({ type: "stage-let-go", id: session.id })}>Let it go</Chip>
          </div>
        </div>
      )}
    </div>
  );
}

function RecoveryFooter() {
  const { state, dispatch } = useStudy();
  const nav = useMobileNav();
  const sheet = useSheet();
  const count = draftCount(state);
  return (
    <div className="flex gap-2">
      <SecondaryButton
        className="h-12 flex-1"
        onClick={() => {
          dispatch({ type: "discard" });
          sheet.close();
        }}
      >
        Cancel
      </SecondaryButton>
      <PrimaryButton
        className="h-12 flex-1 text-[16px]"
        disabled={count === 0}
        onClick={() => {
          dispatch({ type: "save" });
          nav.toast(`Plan saved · ${count} ${count === 1 ? "change" : "changes"}`);
          sheet.close();
        }}
      >
        Save
      </PrimaryButton>
    </div>
  );
}
