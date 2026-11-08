"use client";

import { useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { haptic } from "@/features/ux-mobile/kit/haptics";
import { formatDate } from "@/features/ux-mobile/format";
import { type HeatDay } from "@/features/ux-mobile/model";

type Point = [number, number];

function scale(values: number[], width: number, height: number, pad: number, floor?: number): Point[] {
  const min = floor ?? Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const step = values.length > 1 ? (width - pad * 2) / (values.length - 1) : 0;
  return values.map((value, index) => [pad + index * step, pad + (1 - (value - min) / span) * (height - pad * 2)]);
}

/** Horizontal-tangent curve: smooth, and never overshoots between points. */
function smoothPath(points: Point[]) {
  if (points.length === 0) return "";
  let path = `M${points[0][0]},${points[0][1]}`;
  for (let index = 1; index < points.length; index += 1) {
    const [x0, y0] = points[index - 1];
    const [x1, y1] = points[index];
    const mid = (x0 + x1) / 2;
    path += ` C${mid},${y0} ${mid},${y1} ${x1},${y1}`;
  }
  return path;
}

export function Ring({
  value,
  target,
  size = 64,
  stroke = 7,
  color,
  label,
  className,
  children,
}: {
  value: number;
  target: number;
  size?: number;
  stroke?: number;
  color?: string;
  label: string;
  className?: string;
  children?: ReactNode;
}) {
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const ratio = target > 0 ? Math.min(1, value / target) : 0;
  return (
    <span className={cn("relative inline-flex shrink-0", className)} style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" strokeWidth={stroke} className="stroke-muted" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - ratio)}
          className={cn(!color && "stroke-primary", "transition-[stroke-dashoffset] duration-700 motion-reduce:transition-none")}
          style={color ? { stroke: color } : undefined}
        />
      </svg>
      {children ? <span className="absolute inset-0 flex flex-col items-center justify-center text-center">{children}</span> : null}
    </span>
  );
}

export function Sparkline({
  values,
  width = 84,
  height = 28,
  strokeWidth = 2,
  area = false,
  color,
  label,
  className,
}: {
  values: number[];
  width?: number;
  height?: number;
  strokeWidth?: number;
  area?: boolean;
  color?: string;
  label: string;
  className?: string;
}) {
  const points = scale(values, width, height, strokeWidth + 1);
  const line = smoothPath(points);
  const last = points[points.length - 1];
  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={label}
      className={cn("shrink-0 overflow-visible", !color && "text-primary", className)}
      style={color ? { color } : undefined}
    >
      {area ? (
        <path d={`${line} L${last[0]},${height} L${points[0][0]},${height} Z`} fill="currentColor" opacity={0.14} />
      ) : null}
      <path d={line} fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" />
      {last ? <circle cx={last[0]} cy={last[1]} r={strokeWidth + 1} fill="currentColor" /> : null}
    </svg>
  );
}

export interface BarDatum {
  key: string;
  label: string;
  value: number;
  target?: number;
  segments?: { key: string; value: number; color: string }[];
  ariaLabel?: string;
}

/** Bars you can tap: the picked bar stays, the rest dim. */
export function Bars({
  data,
  height = 120,
  max,
  selected = null,
  onSelect,
  color,
  className,
}: {
  data: BarDatum[];
  height?: number;
  max?: number;
  selected?: string | null;
  onSelect?: (key: string) => void;
  color?: string;
  className?: string;
}) {
  const top = max ?? Math.max(1, ...data.map((datum) => Math.max(datum.value, datum.target ?? 0)));
  return (
    <div className={className}>
      <div className="flex items-end gap-1.5" style={{ height }}>
        {data.map((datum) => {
          const dimmed = selected !== null && selected !== datum.key;
          const body = (
            <>
              {datum.target ? (
                <span
                  className="absolute inset-x-0 bottom-0 rounded-[7px] border border-dashed border-ghost-line"
                  style={{ height: `${(datum.target / top) * 100}%` }}
                />
              ) : null}
              <span
                className="absolute inset-x-0 bottom-0 flex flex-col-reverse overflow-hidden rounded-[7px] transition-[height] duration-500 motion-reduce:transition-none"
                style={{ height: `${(datum.value / top) * 100}%` }}
              >
                {datum.segments ? (
                  datum.segments.map((segment) => (
                    <span
                      key={segment.key}
                      style={{ height: `${(segment.value / Math.max(1, datum.value)) * 100}%`, backgroundColor: segment.color }}
                    />
                  ))
                ) : (
                  <span className={cn("h-full", !color && "bg-primary")} style={color ? { backgroundColor: color } : undefined} />
                )}
              </span>
            </>
          );
          const shared = cn("relative h-full flex-1 transition-opacity duration-200", dimmed && "opacity-35");
          return onSelect ? (
            <button
              key={datum.key}
              type="button"
              aria-label={datum.ariaLabel ?? `${datum.label}: ${datum.value}`}
              aria-pressed={selected === datum.key}
              onClick={() => {
                haptic("selection");
                onSelect(datum.key);
              }}
              className={shared}
            >
              {body}
            </button>
          ) : (
            <span key={datum.key} className={shared} aria-label={datum.ariaLabel} role={datum.ariaLabel ? "img" : undefined}>
              {body}
            </span>
          );
        })}
      </div>
      <div className="mt-1.5 flex gap-1.5" aria-hidden>
        {data.map((datum) => (
          <span
            key={datum.key}
            className={cn(
              "flex-1 text-center text-[11px] text-muted-foreground",
              selected === datum.key && "font-semibold text-foreground"
            )}
          >
            {datum.label}
          </span>
        ))}
      </div>
    </div>
  );
}

/**
 * A trend you can scrub: drag across it (or use arrow keys) and the readout
 * above shows that point. Starts on the latest point.
 */
export function ScrubChart({
  values,
  labels,
  format,
  height = 150,
  floor,
  color,
  label,
  markers = [],
  renderReadout,
  className,
}: {
  values: number[];
  labels: string[];
  format: (value: number) => string;
  height?: number;
  floor?: number;
  color?: string;
  label: string;
  markers?: { index: number; label: string }[];
  renderReadout?: (index: number) => ReactNode;
  className?: string;
}) {
  const [index, setIndex] = useState(values.length - 1);
  const [dragging, setDragging] = useState(false);
  const points = scale(values, 100, 100, 4, floor);
  const line = smoothPath(points);
  const [x, y] = points[index];

  const choose = (next: number) => {
    const clamped = Math.max(0, Math.min(values.length - 1, next));
    if (clamped !== index) {
      haptic("selection");
      setIndex(clamped);
    }
  };

  const fromPointer = (event: PointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width === 0) return;
    choose(Math.round(((event.clientX - rect.left) / rect.width) * (values.length - 1)));
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const moves: Record<string, number> = { ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: values.length - 1 };
    if (event.key in moves) {
      event.preventDefault();
      choose(moves[event.key]);
    }
  };

  return (
    <div className={className}>
      <div className="mb-2 min-h-[52px]" aria-live="polite">
        {renderReadout ? (
          renderReadout(index)
        ) : (
          <>
            <div className="text-[13px] text-muted-foreground">{labels[index]}</div>
            <div className="type-figure text-[28px] leading-tight tabular-nums">{format(values[index])}</div>
          </>
        )}
      </div>
      <div
        role="slider"
        tabIndex={0}
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={values.length - 1}
        aria-valuenow={index}
        aria-valuetext={`${labels[index]}: ${format(values[index])}`}
        onKeyDown={onKeyDown}
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture?.(event.pointerId);
          setDragging(true);
          fromPointer(event);
        }}
        onPointerMove={(event) => {
          if (dragging || event.pointerType === "mouse") fromPointer(event);
        }}
        onPointerUp={() => setDragging(false)}
        onPointerCancel={() => setDragging(false)}
        className={cn("relative touch-none select-none rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring", !color && "text-primary")}
        style={{ height, ...(color ? { color } : {}) }}
      >
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible" aria-hidden>
          <path d={`${line} L${points[points.length - 1][0]},100 L${points[0][0]},100 Z`} fill="currentColor" opacity={0.12} />
          <path d={line} fill="none" stroke="currentColor" strokeWidth={2.5} vectorEffect="non-scaling-stroke" strokeLinecap="round" />
        </svg>
        {markers.map((marker) => (
          <span
            key={marker.index}
            className="absolute top-0 -translate-x-1/2 rounded-full bg-card px-1.5 py-0.5 text-[10px] font-medium text-foreground shadow-sm"
            style={{ left: `${points[marker.index][0]}%` }}
          >
            {marker.label}
          </span>
        ))}
        <span className="absolute inset-y-0 w-px bg-foreground/25" style={{ left: `${x}%` }} aria-hidden />
        <span
          className="absolute size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-card bg-current shadow"
          style={{ left: `${x}%`, top: `${y}%` }}
          aria-hidden
        />
      </div>
      <div className="mt-1.5 flex justify-between text-[11px] text-muted-foreground" aria-hidden>
        <span>{labels[0]}</span>
        <span>{labels[labels.length - 1]}</span>
      </div>
    </div>
  );
}

export function Heatmap({
  weeks,
  cell = 14,
  gap = 3,
  selected = null,
  onSelect,
  label,
  className,
}: {
  weeks: HeatDay[][];
  cell?: number;
  gap?: number;
  selected?: string | null;
  onSelect?: (date: string) => void;
  label: string;
  className?: string;
}) {
  return (
    <div role="group" aria-label={label} className={cn("flex", className)} style={{ gap }}>
      {weeks.map((week) => (
        <div key={week[0].date} className="flex flex-col" style={{ gap }}>
          {week.map((day) => {
            const style = {
              width: cell,
              height: cell,
              borderRadius: Math.max(2, Math.round(cell * 0.28)),
              backgroundColor: day.future ? "transparent" : `var(--gm-heatmap-${day.level})`,
            };
            const classes = cn(
              "block shrink-0",
              day.future && "border border-dashed border-ghost-line",
              selected === day.date && "ring-2 ring-foreground ring-offset-1 ring-offset-card"
            );
            return onSelect && !day.future ? (
              <button
                key={day.date}
                type="button"
                aria-label={`${formatDate(day.date)}: ${day.count} ${day.count === 1 ? "session" : "sessions"}`}
                aria-pressed={selected === day.date}
                onClick={() => {
                  haptic("selection");
                  onSelect(day.date);
                }}
                className={classes}
                style={style}
              />
            ) : (
              <span key={day.date} className={classes} style={style} aria-hidden />
            );
          })}
        </div>
      ))}
    </div>
  );
}

export function Pips({
  done,
  total,
  size = 8,
  color,
  className,
}: {
  done: number;
  total: number;
  size?: number;
  color?: string;
  className?: string;
}) {
  return (
    <span role="img" aria-label={`${done} of ${total}`} className={cn("inline-flex items-center gap-1", className)}>
      {Array.from({ length: total }, (_, index) => (
        <span
          key={index}
          className={cn("rounded-full", index < done ? !color && "bg-primary" : "bg-muted")}
          style={{ width: size, height: size, ...(index < done && color ? { backgroundColor: color } : {}) }}
        />
      ))}
    </span>
  );
}

export function SegmentBar({
  segments,
  height = 10,
  label,
  className,
}: {
  segments: { key: string; value: number; color: string }[];
  height?: number;
  label: string;
  className?: string;
}) {
  const total = segments.reduce((sum, segment) => sum + segment.value, 0) || 1;
  return (
    <div role="img" aria-label={label} className={cn("flex gap-0.5 overflow-hidden rounded-full bg-muted", className)} style={{ height }}>
      {segments
        .filter((segment) => segment.value > 0)
        .map((segment) => (
          <span key={segment.key} style={{ width: `${(segment.value / total) * 100}%`, backgroundColor: segment.color }} />
        ))}
    </div>
  );
}
