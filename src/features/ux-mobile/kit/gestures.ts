"use client";

import { useRef, type MouseEvent, type PointerEvent } from "react";
import { haptic } from "@/features/ux-mobile/kit/haptics";

const LONG_PRESS_MS = 450;
const MOVE_TOLERANCE_PX = 8;

/**
 * Press-and-hold to open a context menu. Right click opens it too, and the
 * click that ends a long press is swallowed so the tap action does not fire.
 */
export function useLongPress(onLongPress?: () => void) {
  const timer = useRef<number | null>(null);
  const fired = useRef(false);
  const origin = useRef<{ x: number; y: number } | null>(null);

  const clear = () => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
  };

  if (!onLongPress) return {};

  const fire = () => {
    clear();
    if (fired.current) return;
    fired.current = true;
    haptic("impact");
    onLongPress();
  };

  return {
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      fired.current = false;
      origin.current = { x: event.clientX, y: event.clientY };
      clear();
      timer.current = window.setTimeout(fire, LONG_PRESS_MS);
    },
    onPointerMove: (event: PointerEvent<HTMLElement>) => {
      const start = origin.current;
      if (start && Math.hypot(event.clientX - start.x, event.clientY - start.y) > MOVE_TOLERANCE_PX) clear();
    },
    onPointerUp: clear,
    onPointerLeave: clear,
    onPointerCancel: clear,
    onContextMenu: (event: MouseEvent<HTMLElement>) => {
      event.preventDefault();
      fire();
    },
    onClickCapture: (event: MouseEvent<HTMLElement>) => {
      if (!fired.current) return;
      event.preventDefault();
      event.stopPropagation();
      fired.current = false;
    },
  };
}
