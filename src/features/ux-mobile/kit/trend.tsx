"use client";

import { useState } from "react";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { ScrubChart } from "@/features/ux-mobile/kit/charts";
import { cn } from "@/lib/utils";

export interface TrendRange {
  key: string;
  label: string;
  values: number[];
  labels: string[];
}

/** A scrubbable trend card with an optional range switch; each range starts on its latest point. */
export function TrendPanel({
  ranges,
  format,
  label,
  color,
  floor,
  height,
  className,
}: {
  ranges: TrendRange[];
  format: (value: number) => string;
  label: string;
  color?: string;
  floor?: number;
  height?: number;
  className?: string;
}) {
  const [key, setKey] = useState(ranges[0].key);
  const range = ranges.find((item) => item.key === key) ?? ranges[0];
  return (
    <div className={cn("mx-4 rounded-[24px] bg-card p-4", className)}>
      {ranges.length > 1 ? (
        <SegmentedControl
          label={`${label} range`}
          options={ranges.map((item) => ({ value: item.key, label: item.label }))}
          value={range.key}
          onChange={setKey}
          className="mb-3 w-full"
        />
      ) : null}
      <ScrubChart
        key={range.key}
        values={range.values}
        labels={range.labels}
        format={format}
        label={label}
        color={color}
        floor={floor}
        height={height}
      />
    </div>
  );
}
