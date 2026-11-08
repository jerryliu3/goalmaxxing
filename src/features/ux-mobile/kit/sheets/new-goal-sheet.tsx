"use client";

import { useState } from "react";
import { Minus, Plus } from "lucide-react";
import { TempoGoalCard } from "@/features/goals/tempo-goal-card";
import { CATEGORY_PRESETS, getCategorySwatchColor, type CategoryPresetId } from "@/lib/goals/category";
import { createDefaultGoalCreationFields } from "@/lib/goals/creation-model";
import type { GoalDifficulty } from "@/lib/goals/types";
import { useMobileNav } from "@/features/ux-mobile/kit/nav-context";
import { Chip, IconButton, PrimaryButton } from "@/features/ux-mobile/kit/primitives";
import { Sheet, useSheet } from "@/features/ux-mobile/kit/sheet";
import { EFFORT_LABEL } from "@/features/ux-mobile/model";

const EFFORTS: GoalDifficulty[] = ["easy", "medium", "hard"];

export function NewGoalSheet() {
  const [base] = useState(createDefaultGoalCreationFields);
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<Exclude<CategoryPresetId, "other">>("health");
  const [count, setCount] = useState(3);
  const [difficulty, setDifficulty] = useState<GoalDifficulty>("medium");
  const fields = {
    ...base,
    title,
    category_selection: category,
    color: getCategorySwatchColor(category),
    recurrence_interval: "weekly" as const,
    target_count: String(count),
    difficulty,
  };
  return (
    <Sheet title="New goal" subtitle="Start with the card" footer={<CreateGoalButton title={title} />}>
      <div className="mx-auto w-[236px] pt-1">
        <TempoGoalCard fields={fields} rotatable={false} />
      </div>
      <label className="mt-5 block">
        <span className="text-[13px] text-muted-foreground">What are you committing to?</span>
        <input
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          placeholder="Morning run"
          className="mt-1 h-12 w-full rounded-[14px] bg-muted px-4 text-[17px] outline-none placeholder:text-muted-foreground"
        />
      </label>
      <div className="mt-4 text-[13px] text-muted-foreground">Category</div>
      <div className="mt-1.5 flex flex-wrap gap-2">
        {CATEGORY_PRESETS.map((preset) => (
          <Chip key={preset.id} selected={category === preset.id} onClick={() => setCategory(preset.id)}>
            {preset.label}
          </Chip>
        ))}
      </div>
      <div className="mt-4 flex items-center justify-between">
        <span className="text-[15px]">Days a week</span>
        <span className="flex items-center gap-1">
          <IconButton label="Fewer days" variant="tinted" className="size-9" onClick={() => setCount(Math.max(1, count - 1))}>
            <Minus className="size-4" />
          </IconButton>
          <span className="type-stat w-8 text-center text-[20px] tabular-nums">{count}</span>
          <IconButton label="More days" variant="tinted" className="size-9" onClick={() => setCount(Math.min(6, count + 1))}>
            <Plus className="size-4" />
          </IconButton>
        </span>
      </div>
      <div className="mt-4 text-[13px] text-muted-foreground">Effort</div>
      <div className="mt-1.5 flex gap-2">
        {EFFORTS.map((effort) => (
          <Chip key={effort} selected={difficulty === effort} onClick={() => setDifficulty(effort)}>
            {EFFORT_LABEL[effort]}
          </Chip>
        ))}
      </div>
    </Sheet>
  );
}

function CreateGoalButton({ title }: { title: string }) {
  const nav = useMobileNav();
  const sheet = useSheet();
  return (
    <PrimaryButton
      disabled={!title.trim()}
      onClick={() => {
        nav.toast(`${title.trim()} created · prototype only`);
        sheet.close();
      }}
    >
      Create goal
    </PrimaryButton>
  );
}
