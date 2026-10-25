"use client";

import { useEffect, useRef, useState, type ReactNode, type UIEvent } from "react";
import { ChevronDown, ChevronLeft } from "lucide-react";
import { cn } from "@/lib/utils";
import { useScreenFrame } from "@/features/ux-mobile/kit/nav-context";
import { IconButton } from "@/features/ux-mobile/kit/primitives";

/**
 * One screen in a stack. The nav bar turns to material once content scrolls
 * under it; a large title collapses into the bar. Pushed screens get a back
 * button and full-screen covers get a dismiss button automatically.
 */
export function Screen({
  title,
  large = false,
  bare = false,
  leading,
  trailing,
  footer,
  className,
  children,
}: {
  title: string;
  /** Large title that scrolls away into the bar, for tab roots. */
  large?: boolean;
  /** Content runs under the status bar; controls float as material circles. */
  bare?: boolean;
  leading?: ReactNode;
  trailing?: ReactNode;
  footer?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  const frame = useScreenFrame();
  const scroller = useRef<HTMLDivElement>(null);
  const lastTop = useRef(0);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    if (frame.scrollSignal > 0) scroller.current?.scrollTo?.({ top: 0, behavior: "smooth" });
  }, [frame.scrollSignal]);

  const onScroll = (event: UIEvent<HTMLDivElement>) => {
    const top = event.currentTarget.scrollTop;
    setScrolled(top > (large ? 40 : bare ? 160 : 2));
    frame.onScroll?.(top, top - lastTop.current);
    lastTop.current = top;
  };

  const back =
    frame.kind === "push" ? (
      <IconButton label="Back" onClick={frame.back} variant={bare && !scrolled ? "material" : "plain"}>
        <ChevronLeft className="size-6" />
      </IconButton>
    ) : frame.kind === "cover" ? (
      <IconButton label="Close" onClick={frame.back} variant={bare && !scrolled ? "material" : "plain"}>
        <ChevronDown className="size-6" />
      </IconButton>
    ) : null;

  const showTitle = bare ? scrolled : !large || scrolled;

  return (
    <section className={cn("mx-view", className)} aria-label={title} data-bare={bare}>
      <div
        ref={scroller}
        className="mx-scroll"
        onScroll={onScroll}
        style={footer ? { paddingBottom: "calc(var(--mx-dock, 0px) + var(--mx-safe-bottom) + 104px)" } : undefined}
      >
        {large ? (
          <h2 className="type-title px-4 pb-1 pt-1 text-[34px] leading-[1.08] tracking-tight">{title}</h2>
        ) : null}
        {children}
      </div>
      <header className="mx-navbar" data-material={scrolled}>
        <div className="flex items-center justify-start">{leading ?? back}</div>
        <div className="mx-navbar-title type-heading" style={{ opacity: showTitle ? 1 : 0 }} aria-hidden={!showTitle}>
          {title}
        </div>
        <div className="flex items-center justify-end gap-0.5">{trailing}</div>
      </header>
      {footer ? <div className="mx-footer">{footer}</div> : null}
    </section>
  );
}
