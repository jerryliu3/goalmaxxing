"use client";

import { useState, type ReactNode } from "react";
import { ChevronLeft, Search } from "lucide-react";
import { TempoGoalCard } from "@/features/goals/tempo-goal-card";
import { CATEGORY_PRESETS } from "@/lib/goals/category";
import { createDefaultGoalCreationFields } from "@/lib/goals/creation-model";
import type { GoalDifficulty } from "@/lib/goals/types";
import { draftCardFields, MAX_DRAFT_COUNT, NEW_GOAL_DRAFT, type GoalDraft } from "@/features/ux-mobile/kit/goal-draft";
import { useMobileNav } from "@/features/ux-mobile/kit/nav-context";
import { Chip, IconButton, ListGroup, ListRow, PrimaryButton, Stepper } from "@/features/ux-mobile/kit/primitives";
import { Screen } from "@/features/ux-mobile/kit/screen";
import { formatDate, shiftDate } from "@/features/ux-mobile/format";
import { EFFORT_LABEL } from "@/features/ux-mobile/model";
import { STUDY_TODAY } from "@/features/ux-mobile/seed";

type Step = "what" | "often" | "until";

const STEPS: { key: Step; label: string }[] = [
  { key: "what", label: "What" },
  { key: "often", label: "How often" },
  { key: "until", label: "Until" },
];

const SUGGESTIONS = ["Morning run", "Learn Spanish", "Read before bed", "Call a friend"];
const EFFORTS: GoalDifficulty[] = ["easy", "medium", "hard"];
const UNTIL_OPTIONS = [
  { label: "No end date", value: "" },
  { label: "End of the year", value: "2026-12-31" },
  { label: "Three months", value: shiftDate(STUDY_TODAY, 91) },
];

function untilLabel(until: string) {
  return until ? formatDate(until, "MMM d, yyyy") : "No end date";
}

function cadenceText(draft: GoalDraft) {
  return `${draft.count}× a week · ${EFFORT_LABEL[draft.difficulty]}`;
}

/** The search pill: planning starts from one obvious place. */
export function PlanPill() {
  const nav = useMobileNav();
  return (
    <button
      type="button"
      onClick={() => nav.present("plan")}
      className="mx-floating mx-press mx-4 flex h-14 w-[calc(100%-32px)] items-center gap-3 rounded-full px-5 text-left"
    >
      <Search className="size-5 shrink-0" aria-hidden />
      <span className="min-w-0">
        <span className="block text-[15px] font-semibold">Plan something</span>
        <span className="block truncate text-[12px] text-muted-foreground">A goal · how often · until when</span>
      </span>
    </button>
  );
}

/** Full-screen creation: one step open at a time, the others collapsed to their answer. */
export function PlanFlow() {
  const nav = useMobileNav();
  const [base] = useState(createDefaultGoalCreationFields);
  const [draft, setDraft] = useState<GoalDraft>(NEW_GOAL_DRAFT);
  const [step, setStep] = useState<Step | "review">("what");
  const update = (patch: Partial<GoalDraft>) => setDraft({ ...draft, ...patch });
  const named = draft.title.trim().length > 0;

  if (step === "review") {
    return (
      <Screen
        title="Review"
        leading={
          <IconButton label="Back" onClick={() => setStep("until")}>
            <ChevronLeft className="size-6" />
          </IconButton>
        }
        footer={
          <PrimaryButton
            onClick={() => {
              nav.dismiss();
              nav.toast(`${draft.title.trim()} created · prototype only`);
            }}
          >
            Create goal
          </PrimaryButton>
        }
      >
        <div className="mx-auto w-[236px] pt-2">
          <TempoGoalCard fields={draftCardFields(base, draft)} rotatable={false} />
        </div>
        <ListGroup className="mt-6">
          <ListRow title="What" chevron={false} trailing={<Value>{draft.title.trim()}</Value>} />
          <ListRow title="How often" chevron={false} trailing={<Value>{cadenceText(draft)}</Value>} />
          <ListRow title="Until" chevron={false} trailing={<Value>{untilLabel(draft.until)}</Value>} />
        </ListGroup>
      </Screen>
    );
  }

  const index = STEPS.findIndex((item) => item.key === step);
  const last = index === STEPS.length - 1;
  const answers: Record<Step, string> = {
    what: named ? draft.title.trim() : "Add a goal",
    often: cadenceText(draft),
    until: untilLabel(draft.until),
  };

  return (
    <Screen
      title="Plan something"
      footer={
        <div className="flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => {
              setDraft(NEW_GOAL_DRAFT);
              setStep("what");
            }}
            className="mx-press text-[15px] font-semibold underline underline-offset-4"
          >
            Clear all
          </button>
          <PrimaryButton
            className="w-auto"
            disabled={!named}
            onClick={() => setStep(last ? "review" : STEPS[index + 1].key)}
          >
            {last ? "Review" : "Next"}
          </PrimaryButton>
        </div>
      }
    >
      <div className="space-y-3 px-4 pt-2">
        {STEPS.map((item) =>
          item.key === step ? (
            <section
              key={item.key}
              aria-label={item.label}
              className="rounded-[26px] bg-card p-5 shadow-[0_8px_28px_color-mix(in_oklab,var(--foreground)_10%,transparent)]"
            >
              {item.key === "what" ? (
                <StepBody heading="What do you want to make time for?">
                  <input
                    aria-label="Goal name"
                    value={draft.title}
                    onChange={(event) => update({ title: event.target.value })}
                    placeholder="Morning run"
                    className="h-12 w-full rounded-[14px] bg-muted px-4 text-[17px] outline-none placeholder:text-muted-foreground"
                  />
                  <div className="mt-3 flex flex-wrap gap-2">
                    {SUGGESTIONS.map((suggestion) => (
                      <Chip key={suggestion} selected={draft.title === suggestion} onClick={() => update({ title: suggestion })}>
                        {suggestion}
                      </Chip>
                    ))}
                  </div>
                  <div className="mt-4 text-[13px] text-muted-foreground">Category</div>
                  <div className="mt-1.5 flex flex-wrap gap-2">
                    {CATEGORY_PRESETS.map((preset) => (
                      <Chip
                        key={preset.id}
                        selected={draft.category === preset.id}
                        onClick={() => update({ category: preset.id })}
                      >
                        {preset.label}
                      </Chip>
                    ))}
                  </div>
                </StepBody>
              ) : item.key === "often" ? (
                <StepBody heading="How often?">
                  <Stepper
                    label="Days a week"
                    value={draft.count}
                    min={1}
                    max={MAX_DRAFT_COUNT}
                    lessLabel="Fewer days"
                    moreLabel="More days"
                    onChange={(count) => update({ count })}
                  />
                  <div className="mt-4 text-[13px] text-muted-foreground">Effort</div>
                  <div className="mt-1.5 flex gap-2">
                    {EFFORTS.map((effort) => (
                      <Chip
                        key={effort}
                        selected={draft.difficulty === effort}
                        onClick={() => update({ difficulty: effort })}
                      >
                        {EFFORT_LABEL[effort]}
                      </Chip>
                    ))}
                  </div>
                </StepBody>
              ) : (
                <StepBody heading="Until when?">
                  <div className="flex flex-wrap gap-2">
                    {UNTIL_OPTIONS.map((option) => (
                      <Chip key={option.label} selected={draft.until === option.value} onClick={() => update({ until: option.value })}>
                        {option.label}
                      </Chip>
                    ))}
                  </div>
                  <p className="mt-3 text-[13px] text-muted-foreground">{untilLabel(draft.until)}</p>
                </StepBody>
              )}
            </section>
          ) : (
            <button
              key={item.key}
              type="button"
              onClick={() => setStep(item.key)}
              className="mx-press flex h-14 w-full items-center justify-between rounded-[18px] bg-card px-5 text-left"
            >
              <span className="text-[14px] text-muted-foreground">{item.label}</span>
              <span className="max-w-[60%] truncate text-[15px] font-semibold">{answers[item.key]}</span>
            </button>
          )
        )}
      </div>
    </Screen>
  );
}

function StepBody({ heading, children }: { heading: string; children: ReactNode }) {
  return (
    <>
      <h3 className="type-heading mb-4 text-[24px] leading-tight">{heading}</h3>
      {children}
    </>
  );
}

function Value({ children }: { children: ReactNode }) {
  return <span className="max-w-[200px] truncate text-[15px] text-muted-foreground">{children}</span>;
}
