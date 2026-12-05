"use client";

import type { ButtonHTMLAttributes, CSSProperties, ReactNode } from "react";
import {
  BookOpen,
  Brain,
  ChevronRight,
  Dumbbell,
  HeartHandshake,
  Leaf,
  Minus,
  NotebookPen,
  Plus,
  RotateCcw,
  Route as RouteIcon,
  Target,
} from "lucide-react";
import type { GoalCategoryKey } from "@cadence/shared/brand";
import { CompletionToggle } from "@/components/ui/completion-toggle";
import { cn } from "@/lib/utils";
import { categoryInk, categoryTile } from "@/features/ux-mobile/kit/color";
import { useLongPress } from "@/features/ux-mobile/kit/gestures";
import { useMobileNav } from "@/features/ux-mobile/kit/nav-context";
import { isSessionDone, studyReducer, weekProgress, type SessionView } from "@/features/ux-mobile/model";
import type { StudyGoal } from "@/features/ux-mobile/seed";
import { useStudy } from "@/features/ux-mobile/study-state";

export function GoalIcon({
  goal,
  size,
  strokeWidth,
  className,
}: {
  goal: StudyGoal;
  size?: number;
  strokeWidth?: number;
  className?: string;
}) {
  switch (goal.id) {
    case "tempo":
      return <RouteIcon size={size} strokeWidth={strokeWidth} className={className} aria-hidden />;
    case "deep":
      return <Brain size={size} strokeWidth={strokeWidth} className={className} aria-hidden />;
    case "read":
      return <BookOpen size={size} strokeWidth={strokeWidth} className={className} aria-hidden />;
    case "strength":
      return <Dumbbell size={size} strokeWidth={strokeWidth} className={className} aria-hidden />;
    case "call":
      return <HeartHandshake size={size} strokeWidth={strokeWidth} className={className} aria-hidden />;
    case "reset":
      return <RotateCcw size={size} strokeWidth={strokeWidth} className={className} aria-hidden />;
    case "budget":
      return <Leaf size={size} strokeWidth={strokeWidth} className={className} aria-hidden />;
    case "launch":
      return <NotebookPen size={size} strokeWidth={strokeWidth} className={className} aria-hidden />;
    default:
      return <Target size={size} strokeWidth={strokeWidth} className={className} aria-hidden />;
  }
}

export function Pressable({ className, type = "button", ...props }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type={type} className={cn("mx-press text-left", className)} {...props} />;
}

export function IconButton({
  label,
  variant = "plain",
  className,
  children,
  ...props
}: {
  label: string;
  variant?: "plain" | "tinted" | "material" | "primary";
} & Omit<ButtonHTMLAttributes<HTMLButtonElement>, "aria-label">) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={cn(
        "mx-press inline-flex size-11 shrink-0 items-center justify-center rounded-full",
        variant === "tinted" && "bg-muted text-foreground",
        variant === "material" && "mx-floating rounded-full",
        variant === "primary" && "bg-primary text-primary-foreground",
        className
      )}
      {...props}
    >
      {children}
    </button>
  );
}

export function Chip({
  selected = false,
  className,
  children,
  ...props
}: { selected?: boolean } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      className={cn(
        "mx-press inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-[14px]",
        selected
          ? "border-transparent bg-selection font-medium text-selection-foreground"
          : "border-border bg-card text-foreground",
        className
      )}
      {...props}
    >
      {children}
    </button>
  );
}

export function ChipRow({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn("flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden", className)}>
      {children}
    </div>
  );
}

export function SnapRow({ children, className, label }: { children: ReactNode; className?: string; label?: string }) {
  return (
    <div className={cn("mx-snap-row", className)} role={label ? "group" : undefined} aria-label={label}>
      {children}
    </div>
  );
}

export function Avatar({
  initials,
  category,
  size = 36,
  ring = false,
  className,
}: {
  initials: string;
  category?: GoalCategoryKey;
  size?: number;
  ring?: boolean;
  className?: string;
}) {
  return (
    <span
      aria-hidden
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-full font-semibold",
        !category && "bg-muted text-foreground",
        ring && "ring-2 ring-page",
        className
      )}
      style={{ width: size, height: size, fontSize: Math.round(size * 0.36), ...(category ? categoryTile(category) : {}) }}
    >
      {initials}
    </span>
  );
}

export function Section({
  title,
  action,
  children,
  className,
}: {
  title?: string;
  action?: { label: string; onPress: () => void };
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("mt-7", className)} aria-label={title}>
      {title || action ? (
        <div className="mb-2.5 flex items-baseline justify-between gap-3 px-4">
          {title ? <h3 className="type-heading text-[20px] leading-tight">{title}</h3> : <span />}
          {action ? (
            <button type="button" onClick={action.onPress} className="mx-press text-[15px] text-muted-foreground">
              {action.label}
            </button>
          ) : null}
        </div>
      ) : null}
      {children}
    </section>
  );
}

export function ListGroup({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={cn(
        "mx-4 overflow-hidden rounded-[22px] bg-card text-card-foreground [&>*+*]:border-t [&>*+*]:border-border",
        className
      )}
    >
      {children}
    </div>
  );
}

/**
 * A tappable row whose trailing controls stay separately tappable: the title
 * button stretches over the row, and trailing content sits above it.
 */
export function ListRow({
  leading,
  title,
  subtitle,
  trailing,
  onPress,
  onLongPress,
  chevron = Boolean(onPress),
  className,
  titleClassName,
}: {
  leading?: ReactNode;
  title: ReactNode;
  subtitle?: ReactNode;
  trailing?: ReactNode;
  onPress?: () => void;
  onLongPress?: () => void;
  chevron?: boolean;
  className?: string;
  titleClassName?: string;
}) {
  const longPress = useLongPress(onLongPress);
  const titleNode = <span className={cn("type-item block truncate text-[16px] leading-snug", titleClassName)}>{title}</span>;
  return (
    <div className={cn("relative flex min-h-[54px] items-center gap-3 px-4 py-2.5", className)}>
      {leading}
      <span className="min-w-0 flex-1">
        {onPress ? (
          <button
            type="button"
            onClick={onPress}
            {...longPress}
            className="block w-full text-left after:absolute after:inset-0 after:content-[''] active:after:bg-foreground/5"
          >
            {titleNode}
          </button>
        ) : (
          titleNode
        )}
        {subtitle ? <span className="block truncate text-[13px] text-muted-foreground">{subtitle}</span> : null}
      </span>
      {trailing ? <span className="relative z-10 flex shrink-0 items-center gap-2">{trailing}</span> : null}
      {chevron ? <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden /> : null}
    </div>
  );
}

/**
 * A card that opens on tap and offers a context menu on long press. Content
 * ignores pointer events so the card stays one target; wrap inner controls in
 * `pointer-events-auto`.
 */
export function Tile({
  label,
  onPress,
  onLongPress,
  className,
  style,
  children,
}: {
  label: string;
  onPress?: () => void;
  onLongPress?: () => void;
  className?: string;
  style?: CSSProperties;
  children: ReactNode;
}) {
  const longPress = useLongPress(onLongPress);
  return (
    <div className={cn("mx-press relative overflow-hidden rounded-[22px]", className)} style={style}>
      {onPress ? (
        <button type="button" aria-label={label} onClick={onPress} {...longPress} className="absolute inset-0 z-0" />
      ) : null}
      <div className={cn("relative z-[1] h-full", onPress && "pointer-events-none")}>{children}</div>
    </div>
  );
}

/** Completes or undoes a session through the one toggle, with the undo toast every surface shows. */
export function useToggleSession() {
  const { state, dispatch } = useStudy();
  const nav = useMobileNav();
  return (session: SessionView) => {
    const done = isSessionDone(state, session.id);
    const action = { type: "toggle-complete", id: session.id } as const;
    const week = weekProgress(studyReducer(state, action));
    dispatch(action);
    nav.toast(
      done ? `${session.goal.title} marked not done` : `${session.goal.title} done · ${week.done} of ${week.planned} this week`,
      () => dispatch(action)
    );
  };
}

/** Hold-to-complete through the production toggle, with an undo toast. */
export function HoldComplete({
  session,
  size = "md",
  chrome = "button",
  className,
}: {
  session: SessionView;
  size?: "sm" | "md" | "lg";
  chrome?: "button" | "plain";
  className?: string;
}) {
  const { state } = useStudy();
  const toggle = useToggleSession();
  const done = isSessionDone(state, session.id);
  return (
    <CompletionToggle
      completed={done}
      size={size}
      chrome={chrome}
      className={cn("pointer-events-auto", className)}
      disabled={!session.live}
      aria-label={`${done ? "Undo" : "Complete"} ${session.goal.title}`}
      title={done ? "Hold to undo" : "Hold to complete"}
      onClick={() => toggle(session)}
    />
  );
}

export function GoalGlyph({
  goal,
  size = 40,
  className,
}: {
  goal: StudyGoal;
  size?: number;
  className?: string;
}) {
  return (
    <span
      aria-hidden
      className={cn("inline-flex shrink-0 items-center justify-center rounded-[30%]", className)}
      style={{ width: size, height: size, ...categoryTile(goal.category) }}
    >
      <GoalIcon goal={goal} size={Math.round(size * 0.5)} strokeWidth={2} />
    </span>
  );
}

export function CategoryDot({ category, className }: { category: GoalCategoryKey; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn("inline-block size-2 shrink-0 rounded-full", className)}
      style={{ backgroundColor: categoryInk(category) }}
    />
  );
}

export function Stat({
  label,
  value,
  detail,
  className,
}: {
  label: string;
  value: ReactNode;
  detail?: ReactNode;
  className?: string;
}) {
  return (
    <div className={className}>
      <div className="text-[13px] text-muted-foreground">{label}</div>
      <div className="type-stat text-[24px] leading-tight tabular-nums">{value}</div>
      {detail ? <div className="text-[12px] text-muted-foreground">{detail}</div> : null}
    </div>
  );
}

export function ProgressBar({
  value,
  target,
  color,
  label,
  className,
}: {
  value: number;
  target: number;
  color?: string;
  label: string;
  className?: string;
}) {
  const percent = target > 0 ? Math.min(100, (value / target) * 100) : 0;
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={target}
      aria-valuenow={value}
      className={cn("h-1.5 overflow-hidden rounded-full bg-muted", className)}
    >
      <div
        className="h-full rounded-full bg-primary transition-[width] duration-500 motion-reduce:transition-none"
        style={{ width: `${percent}%`, ...(color ? { backgroundColor: color } : {}) }}
      />
    </div>
  );
}

export function Stepper({
  label,
  value,
  min,
  max,
  lessLabel,
  moreLabel,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  lessLabel: string;
  moreLabel: string;
  onChange: (value: number) => void;
}) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-[15px]">{label}</span>
      <span className="flex items-center gap-1">
        <IconButton
          label={lessLabel}
          variant="tinted"
          className="size-9"
          disabled={value <= min}
          onClick={() => onChange(Math.max(min, value - 1))}
        >
          <Minus className="size-4" />
        </IconButton>
        <span className="type-stat w-8 text-center text-[20px] tabular-nums" aria-live="polite">
          {value}
        </span>
        <IconButton
          label={moreLabel}
          variant="tinted"
          className="size-9"
          disabled={value >= max}
          onClick={() => onChange(Math.min(max, value + 1))}
        >
          <Plus className="size-4" />
        </IconButton>
      </span>
    </div>
  );
}

export function SaveBar({ count, onSave, onCancel }: { count: number; onSave: () => void; onCancel: () => void }) {
  return (
    <div className="mx-floating flex items-center gap-1 py-2 pl-4 pr-2" role="region" aria-label="Staged changes">
      <span className="min-w-0 flex-1 text-[15px]">
        <span className="font-semibold">
          {count} {count === 1 ? "change" : "changes"}
        </span>{" "}
        <span className="text-muted-foreground">not saved</span>
      </span>
      <button type="button" onClick={onCancel} className="mx-press h-10 rounded-full px-4 text-[15px] text-muted-foreground">
        Cancel
      </button>
      <button
        type="button"
        onClick={onSave}
        className="mx-press h-10 rounded-full bg-primary px-5 text-[15px] font-semibold text-primary-foreground"
      >
        Save
      </button>
    </div>
  );
}

export function PrimaryButton({
  className,
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      className={cn(
        "mx-press inline-flex h-[52px] w-full items-center justify-center gap-2 rounded-full bg-primary px-6 text-[17px] font-semibold text-primary-foreground disabled:opacity-50",
        className
      )}
      {...props}
    >
      {children}
    </button>
  );
}

export function SecondaryButton({
  className,
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      className={cn(
        "mx-press inline-flex h-11 items-center justify-center gap-2 rounded-full bg-muted px-4 text-[15px] font-medium text-foreground",
        className
      )}
      {...props}
    >
      {children}
    </button>
  );
}
