"use client";

import { useEffect, useRef, type ReactNode, type RefObject } from "react";
import { animate, motion, useMotionValue, useReducedMotion, useTransform } from "motion/react";
import { haptic } from "@/features/ux-mobile/kit/haptics";

export type SwipeDirection = "left" | "right";

export interface DeckCard {
  id: string;
  label: string;
  content: ReactNode;
  right?: { label: string; run: () => void };
  left?: { label: string; run: () => void };
}

const THRESHOLD = 110;
const FLING = 560;
const BEHIND = 2;

function TopCard({ card, flingRef }: { card: DeckCard; flingRef: RefObject<(direction: SwipeDirection) => void> }) {
  const reduced = Boolean(useReducedMotion());
  const x = useMotionValue(0);
  const rotate = useTransform(x, [-280, 280], [-12, 12]);
  const rightCue = useTransform(x, [24, THRESHOLD], [0, 1]);
  const leftCue = useTransform(x, [-THRESHOLD, -24], [1, 0]);
  const leaving = useRef(false);

  const fling = (direction: SwipeDirection) => {
    const action = direction === "right" ? card.right : card.left;
    if (!action || leaving.current) return;
    leaving.current = true;
    haptic(direction === "right" ? "success" : "selection");
    // A card sent to the back of a one-card deck stays on top, so it has to come back.
    const finish = () => {
      action.run();
      leaving.current = false;
      x.jump(0);
    };
    if (reduced) finish();
    else animate(x, direction === "right" ? FLING : -FLING, { duration: 0.22, ease: "easeIn" }).then(finish);
  };

  useEffect(() => {
    flingRef.current = fling;
  });

  return (
    <motion.div
      role="group"
      aria-roledescription="card"
      aria-label={card.label}
      tabIndex={0}
      drag={reduced ? false : "x"}
      dragMomentum={false}
      onDragEnd={(_, info) => {
        const swipe = info.offset.x + info.velocity.x * 0.15;
        if (swipe > THRESHOLD && card.right) fling("right");
        else if (swipe < -THRESHOLD && card.left) fling("left");
        else animate(x, 0, { type: "spring", stiffness: 500, damping: 34 });
      }}
      onKeyDown={(event) => {
        if (event.key === "ArrowRight") fling("right");
        if (event.key === "ArrowLeft") fling("left");
      }}
      style={{ x, rotate }}
      className="absolute inset-0 z-10 cursor-grab touch-pan-y rounded-[28px] outline-none focus-visible:ring-2 focus-visible:ring-foreground active:cursor-grabbing"
    >
      {card.content}
      {card.right ? (
        <motion.span
          aria-hidden
          style={{ opacity: rightCue }}
          className="absolute left-5 top-5 -rotate-12 rounded-xl border-[3px] border-current px-3 py-1 text-[20px] font-bold uppercase"
        >
          {card.right.label}
        </motion.span>
      ) : null}
      {card.left ? (
        <motion.span
          aria-hidden
          style={{ opacity: leftCue }}
          className="absolute right-5 top-5 rotate-12 rounded-xl border-[3px] border-current px-3 py-1 text-[20px] font-bold uppercase"
        >
          {card.left.label}
        </motion.span>
      ) : null}
    </motion.div>
  );
}

/**
 * A stack where only the top card acts: drag it past the threshold, use the
 * arrow keys, or call `fling` from the controls under the deck.
 */
export function SwipeDeck({
  label,
  cards,
  empty,
  controls,
  className,
}: {
  label: string;
  cards: DeckCard[];
  empty: ReactNode;
  controls?: (fling: (direction: SwipeDirection) => void, top: DeckCard) => ReactNode;
  className?: string;
}) {
  const flingRef = useRef<(direction: SwipeDirection) => void>(() => {});
  const top = cards[0];

  return (
    <div className={className}>
      <div role="group" aria-label={label} className="relative mx-4 h-[392px]">
        {top ? (
          <>
            {cards
              .slice(1, BEHIND + 1)
              .reverse()
              .map((card) => {
                const depth = cards.indexOf(card);
                return (
                  <div
                    key={card.id}
                    aria-hidden
                    inert
                    className="absolute inset-0 transition-transform duration-300 ease-out motion-reduce:transition-none"
                    style={{ transform: `translateY(${depth * 14}px) scale(${1 - depth * 0.05})`, zIndex: BEHIND - depth }}
                  >
                    {card.content}
                  </div>
                );
              })}
            <TopCard key={top.id} card={top} flingRef={flingRef} />
          </>
        ) : (
          empty
        )}
      </div>
      {top && controls ? (
        <div className="mx-4 mt-7 flex items-center justify-center gap-5">
          {controls((direction) => flingRef.current(direction), top)}
        </div>
      ) : null}
    </div>
  );
}
