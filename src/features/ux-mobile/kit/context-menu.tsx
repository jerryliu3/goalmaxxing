"use client";

import { useEffect } from "react";
import { motion, useReducedMotion } from "motion/react";
import { cn } from "@/lib/utils";
import type { MenuSpec } from "@/features/ux-mobile/kit/nav-context";

/** Long-press menu: the pressed item lifts over a blurred screen with its actions. */
export function ContextMenuLayer({ menu, onClose }: { menu: MenuSpec; onClose: () => void }) {
  const reduced = Boolean(useReducedMotion());

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="mx-layer z-[65] flex flex-col items-center justify-center px-6">
      <motion.div
        className="mx-menu-backdrop"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
        aria-hidden
      />
      <motion.div
        className="relative flex w-full flex-col items-center gap-3"
        initial={reduced ? false : { scale: 0.92, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        exit={{ scale: 0.96, opacity: 0 }}
        transition={{ type: "spring", stiffness: 520, damping: 34 }}
      >
        {menu.preview ? <div className="pointer-events-none w-full">{menu.preview}</div> : null}
        <div
          role="menu"
          aria-label={menu.title ?? "Actions"}
          className="w-[260px] self-start overflow-hidden rounded-[16px] bg-popover text-popover-foreground shadow-xl [&>*+*]:border-t [&>*+*]:border-border"
        >
          {menu.title ? <div className="px-4 py-2 text-[13px] text-muted-foreground">{menu.title}</div> : null}
          {menu.items.map((item) => (
            <button
              key={item.label}
              type="button"
              role="menuitem"
              onClick={() => {
                onClose();
                item.onSelect();
              }}
              className={cn(
                "flex w-full items-center justify-between gap-3 px-4 py-3 text-left text-[16px] active:bg-muted",
                item.destructive && "text-destructive"
              )}
            >
              <span>{item.label}</span>
              {item.icon ? <item.icon className="size-[18px] shrink-0" aria-hidden /> : null}
            </button>
          ))}
        </div>
      </motion.div>
    </div>
  );
}
