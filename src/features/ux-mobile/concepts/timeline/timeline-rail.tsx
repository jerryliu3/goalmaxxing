"use client";

import { useRef } from "react";
import { Check, GripVertical } from "lucide-react";
import { motion, useDragControls, useMotionValue, useReducedMotion, useTransform } from "motion/react";
import type { GoalCategoryKey } from "@cadence/shared/brand";
import { cn } from "@/lib/utils";
import { categoryTile } from "@/features/ux-mobile/kit/color";
import { haptic } from "@/features/ux-mobile/kit/haptics";
import { formatTime, toMinutes } from "@/features/ux-mobile/format";
import type { SessionView } from "@/features/ux-mobile/model";

const START_HOUR = 6;
const END_HOUR = 23;
const HOUR_PX = 56;
const PX_PER_MIN = HOUR_PX / 60;
const SLOT_MIN = 15;
const BLOCK_MIN = 45;
const FIRST_MIN = START_HOUR * 60;
const LAST_MIN = END_HOUR * 60 - BLOCK_MIN;

export interface RailBlock {
  id: string;
  title: string;
  time: string;
  category: GoalCategoryKey;
  done: boolean;
  staged?: boolean;
  label: string;
  onPress?: () => void;
  /** Makes the block draggable in 15-minute steps, with arrow keys as the alternative. */
  onMove?: (time: string) => void;
}

export interface RailColumn {
  key: string;
  label?: string;
  blocks: RailBlock[];
}

type TimedSession = SessionView & { time: string };

/** Sessions with a clock time; this week's slips wait for Review instead of sitting on the rail. */
export function railSessions(sessions: SessionView[]) {
  return sessions.filter(
    (session): session is TimedSession =>
      session.time !== null && session.draft !== "let-go" && !(session.live && session.status === "missed")
  );
}

export function sessionBlock(session: TimedSession): RailBlock {
  const note = session.draft
    ? " · not saved"
    : session.done
      ? " · done"
      : session.status === "missed"
        ? " · missed"
        : "";
  return {
    id: session.id,
    title: session.goal.title,
    time: session.time,
    category: session.goal.category,
    done: session.done,
    staged: session.draft === "move",
    label: `${session.goal.title}, ${formatTime(session.time)}${note}`,
  };
}

function snap(minutes: number) {
  return Math.min(LAST_MIN, Math.max(FIRST_MIN, Math.round(minutes / SLOT_MIN) * SLOT_MIN));
}

function clockTime(minutes: number) {
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

function topOf(minutes: number) {
  return (minutes - FIRST_MIN) * PX_PER_MIN;
}

function Block({ block }: { block: RailBlock }) {
  const reduced = Boolean(useReducedMotion());
  const controls = useDragControls();
  const y = useMotionValue(0);
  const dragged = useRef(false);
  const base = toMinutes(block.time);
  const preview = useTransform(y, (offset) => formatTime(clockTime(snap(base + offset / PX_PER_MIN))));
  const previewOpacity = useTransform(y, (offset) => (offset === 0 ? 0 : 1));
  const movable = Boolean(block.onMove);
  const draggable = movable && !reduced;

  const move = (minutes: number) => {
    const next = snap(minutes);
    if (next !== base) block.onMove?.(clockTime(next));
  };

  const body = (
    <>
      <span className="flex min-w-0 items-center gap-1.5">
        {block.done ? <Check className="size-3.5 shrink-0" strokeWidth={3} aria-hidden /> : null}
        <span className="truncate text-[14px] font-semibold">{block.title}</span>
      </span>
      <span className="text-[12px] tabular-nums opacity-75">{formatTime(block.time)}</span>
    </>
  );
  const className = cn(
    "absolute inset-x-1 flex flex-col items-start overflow-hidden rounded-[12px] px-2.5 py-1.5 text-left",
    block.done && "opacity-60",
    block.staged && "outline-2 outline-dashed outline-current -outline-offset-2"
  );
  const style = { top: topOf(base), height: BLOCK_MIN * PX_PER_MIN - 3, ...categoryTile(block.category) };

  if (!block.onPress && !movable) {
    return (
      <div role="img" aria-label={block.label} className={className} style={style}>
        {body}
      </div>
    );
  }

  return (
    <motion.button
      type="button"
      aria-label={block.label}
      aria-keyshortcuts={movable ? "ArrowUp ArrowDown" : undefined}
      drag={draggable ? "y" : false}
      dragListener={false}
      dragControls={controls}
      dragMomentum={false}
      dragElastic={0}
      onDragStart={() => {
        dragged.current = true;
        haptic("selection");
      }}
      onDragEnd={(_, info) => {
        y.jump(0);
        move(base + info.offset.y / PX_PER_MIN);
        window.setTimeout(() => {
          dragged.current = false;
        }, 0);
      }}
      onClick={() => {
        if (!dragged.current) block.onPress?.();
      }}
      onKeyDown={(event) => {
        if (!movable || (event.key !== "ArrowUp" && event.key !== "ArrowDown")) return;
        event.preventDefault();
        move(base + (event.key === "ArrowUp" ? -SLOT_MIN : SLOT_MIN));
      }}
      whileDrag={{ scale: 1.03, zIndex: 20, boxShadow: "0 10px 24px rgb(0 0 0 / 0.18)" }}
      className={cn(className, draggable && "pr-9")}
      style={{ ...style, y }}
    >
      {body}
      {draggable ? (
        <>
          <motion.span
            aria-hidden
            style={{ opacity: previewOpacity }}
            className="pointer-events-none absolute bottom-1.5 right-9 text-[12px] font-semibold tabular-nums"
          >
            {preview}
          </motion.span>
          {/* Only the grip starts a drag, so the rest of the block still scrolls the day. */}
          <span
            aria-hidden
            onPointerDown={(event) => controls.start(event)}
            className="absolute inset-y-0 right-0 grid w-9 cursor-grab touch-none place-items-center opacity-60 active:cursor-grabbing"
          >
            <GripVertical className="size-4" />
          </span>
        </>
      ) : null}
    </motion.button>
  );
}

/**
 * A day as a column of time: hour lines, a now line, and blocks placed at
 * their start. Several columns share one gutter, for days side by side.
 */
export function TimeRail({ columns, now = null }: { columns: RailColumn[]; now?: string | null }) {
  const hours = Array.from({ length: END_HOUR - START_HOUR + 1 }, (_, index) => START_HOUR + index);
  const height = (END_HOUR - START_HOUR) * HOUR_PX;
  return (
    <div className="px-2">
      {columns.some((column) => column.label) ? (
        <div className="flex pb-2 pl-12" aria-hidden>
          {columns.map((column) => (
            <span key={column.key} className="flex-1 text-center text-[13px] font-semibold text-muted-foreground">
              {column.label}
            </span>
          ))}
        </div>
      ) : null}
      <div className="relative flex" style={{ height }}>
        <div className="relative w-12 shrink-0" aria-hidden>
          {hours.map((hour) => (
            <span
              key={hour}
              className="absolute right-2 -translate-y-1/2 text-[11px] tabular-nums text-muted-foreground"
              style={{ top: (hour - START_HOUR) * HOUR_PX }}
            >
              {formatTime(clockTime(hour * 60)).replace(":00", "")}
            </span>
          ))}
        </div>
        <div className="relative flex flex-1 gap-1">
          {hours.map((hour) => (
            <span
              key={hour}
              aria-hidden
              className="pointer-events-none absolute inset-x-0 border-t border-border"
              style={{ top: (hour - START_HOUR) * HOUR_PX }}
            />
          ))}
          {columns.map((column) => (
            <div key={column.key} role="group" aria-label={column.label ?? "Day"} className="relative flex-1">
              {column.blocks.map((block) => (
                <Block key={block.id} block={block} />
              ))}
            </div>
          ))}
          {now ? (
            <div
              role="img"
              aria-label={`Now, ${formatTime(now)}`}
              className="pointer-events-none absolute inset-x-0 z-10 flex items-center"
              style={{ top: topOf(toMinutes(now)) - 4 }}
            >
              <span className="-ml-1 size-2 rounded-full bg-today" />
              <span className="h-0.5 flex-1 bg-today" />
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
