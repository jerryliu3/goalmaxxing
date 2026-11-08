"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type PointerEvent,
  type ReactNode,
} from "react";
import { animate, motion, useMotionValue, useReducedMotion, useTransform } from "motion/react";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { haptic } from "@/features/ux-mobile/kit/haptics";
import { MobileNavContext } from "@/features/ux-mobile/kit/nav-context";
import { IconButton } from "@/features/ux-mobile/kit/primitives";

const DETENT_FRACTION = { peek: 0.3, medium: 0.56, large: 0.93 } as const;
const FALLBACK_LAYER_HEIGHT = 852;
const SPRING = { type: "spring", stiffness: 420, damping: 42 } as const;

export type Detent = keyof typeof DETENT_FRACTION;

const SheetContext = createContext<{ close: () => void; detent: Detent; setDetent: (detent: Detent) => void } | null>(
  null
);

export function useSheet() {
  const sheet = useContext(SheetContext);
  if (!sheet) throw new Error("useSheet must be used inside Sheet");
  return sheet;
}

function isControl(target: EventTarget) {
  return target instanceof Element && Boolean(target.closest("button, a, input, textarea, select, [role='slider']"));
}

/**
 * A bottom sheet with detents. Modal sheets dim the screen and close by drag,
 * scrim tap, or Escape. Non-modal sheets persist over content, like a map's.
 */
export function Sheet({
  title,
  subtitle,
  detents = ["large"],
  initialDetent,
  modal = true,
  aboveDock = false,
  onClose,
  onDetentChange,
  headerAccessory,
  footer,
  className,
  children,
}: {
  title: string;
  subtitle?: ReactNode;
  detents?: Detent[];
  initialDetent?: Detent;
  modal?: boolean;
  /** Persistent sheets inside a screen sit above the tab bar and anything docked on it. */
  aboveDock?: boolean;
  onClose?: () => void;
  onDetentChange?: (detent: Detent) => void;
  headerAccessory?: ReactNode;
  footer?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  const nav = useContext(MobileNavContext);
  const reduced = Boolean(useReducedMotion());
  const sorted = [...detents].sort((left, right) => DETENT_FRACTION[left] - DETENT_FRACTION[right]);
  const [layerHeight, setLayerHeight] = useState(FALLBACK_LAYER_HEIGHT);
  const [detent, setDetentState] = useState<Detent>(initialDetent ?? sorted[sorted.length - 1]);
  const height = useMotionValue(0);
  const scrim = useTransform(height, (value) => Math.min(1, value / (layerHeight * 0.45)));
  const drag = useRef<{ startY: number; startHeight: number; lastY: number; lastTime: number; velocity: number } | null>(
    null
  );

  const measure = useCallback((element: HTMLDivElement | null) => {
    if (element && element.clientHeight > 0) setLayerHeight(element.clientHeight);
  }, []);

  const finish = onClose ?? nav?.closeSheet;
  const close = useCallback(() => {
    if (reduced) {
      finish?.();
      return;
    }
    animate(height, 0, { ...SPRING, onComplete: () => finish?.() });
  }, [finish, height, reduced]);

  const setDetent = useCallback(
    (next: Detent) => {
      setDetentState(next);
      onDetentChange?.(next);
      const target = Math.round(layerHeight * DETENT_FRACTION[next]);
      if (reduced) height.set(target);
      else animate(height, target, SPRING);
    },
    [height, layerHeight, onDetentChange, reduced]
  );

  useEffect(() => {
    const target = Math.round(layerHeight * DETENT_FRACTION[detent]);
    if (reduced) height.set(target);
    else animate(height, target, SPRING);
  }, [detent, height, layerHeight, reduced]);

  useEffect(() => {
    if (!modal) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [close, modal]);

  const onPointerDown = (event: PointerEvent<HTMLElement>) => {
    if (isControl(event.target)) return;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    drag.current = {
      startY: event.clientY,
      startHeight: height.get(),
      lastY: event.clientY,
      lastTime: event.timeStamp,
      velocity: 0,
    };
  };

  const onPointerMove = (event: PointerEvent<HTMLElement>) => {
    const state = drag.current;
    if (!state) return;
    const max = layerHeight * DETENT_FRACTION[sorted[sorted.length - 1]];
    height.set(Math.max(0, Math.min(max + 24, state.startHeight - (event.clientY - state.startY))));
    const elapsed = event.timeStamp - state.lastTime;
    if (elapsed > 0) state.velocity = (event.clientY - state.lastY) / elapsed;
    state.lastY = event.clientY;
    state.lastTime = event.timeStamp;
  };

  const onPointerUp = () => {
    const state = drag.current;
    drag.current = null;
    if (!state) return;
    const projected = height.get() - state.velocity * 160;
    const sizes = sorted.map((item) => ({ detent: item, height: layerHeight * DETENT_FRACTION[item] }));
    if (modal && projected < sizes[0].height * 0.55) {
      close();
      return;
    }
    const nearest = sizes.reduce((best, size) =>
      Math.abs(size.height - projected) < Math.abs(best.height - projected) ? size : best
    );
    if (nearest.detent !== detent) haptic("selection");
    setDetent(nearest.detent);
  };

  const dragHandlers = {
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onPointerCancel: onPointerUp,
  };

  return (
    <SheetContext.Provider value={{ close, detent, setDetent }}>
      <div
        ref={measure}
        className={cn("mx-layer", !modal && "pointer-events-none")}
        style={
          aboveDock
            ? { bottom: "calc(var(--mx-dock, 0px) + var(--mx-dock-stack, 0px) + var(--mx-safe-bottom))" }
            : undefined
        }
      >
        {modal ? <motion.div className="mx-scrim" style={{ opacity: scrim }} onClick={close} aria-hidden /> : null}
        <motion.div
          role="dialog"
          aria-modal={modal || undefined}
          aria-label={title}
          data-modal={modal}
          className={cn("mx-sheet pointer-events-auto", className)}
          style={{ height }}
        >
          <div className="mx-grabber" {...dragHandlers} aria-hidden />
          <div className="flex touch-none items-start gap-3 px-5 pb-2 pt-1.5" {...dragHandlers}>
            <div className="min-w-0 flex-1 pt-1.5">
              <h2 className="type-heading text-[20px] leading-tight">{title}</h2>
              {subtitle ? <div className="mt-0.5 text-[14px] text-muted-foreground">{subtitle}</div> : null}
            </div>
            {modal ? (
              <IconButton label="Close" variant="tinted" className="size-9" onClick={close}>
                <X className="size-4" />
              </IconButton>
            ) : null}
          </div>
          {headerAccessory}
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-6">{children}</div>
          {footer ? (
            <div className="border-t border-border px-5 pb-[calc(var(--mx-safe-bottom)+10px)] pt-3">{footer}</div>
          ) : null}
        </motion.div>
      </div>
    </SheetContext.Provider>
  );
}
