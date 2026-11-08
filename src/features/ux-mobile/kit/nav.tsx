"use client";

import { Fragment, useCallback, useEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { AnimatePresence, motion, useDragControls, useReducedMotion } from "motion/react";
import { Sunrise, type LucideIcon } from "lucide-react";
import { APP_TABS, type AppTab } from "@/components/navigation/tabs";
import { cn } from "@/lib/utils";
import { ContextMenuLayer } from "@/features/ux-mobile/kit/context-menu";
import { haptic } from "@/features/ux-mobile/kit/haptics";
import {
  MobileNavContext,
  ScreenFrameContext,
  type MenuSpec,
  type MobileNav,
  type Route,
  type ScreenFrame,
  type TabKey,
} from "@/features/ux-mobile/kit/nav-context";
import { SaveBar } from "@/features/ux-mobile/kit/primitives";
import { SharedSheet } from "@/features/ux-mobile/kit/shared-sheets";
import { formatDate } from "@/features/ux-mobile/format";
import { CHECK_IN_RANGE, draftCount } from "@/features/ux-mobile/model";
import { useStudy } from "@/features/ux-mobile/study-state";

const PUSH_SPRING = { type: "spring", stiffness: 380, damping: 40 } as const;
const COVER_SPRING = { type: "spring", stiffness: 340, damping: 36 } as const;
const TAB_BAR_HEIGHT = { standard: 56, center: 56, floating: 64 } as const;
const ACCESSORY_HEIGHT = 64;
const PROMPT_HEIGHT = 72;
const SAVE_BAR_HEIGHT = 64;
const TOAST_MS = 4000;
const EMPTY_STACKS: Record<TabKey, Route[]> = { calendar: [], goals: [], growth: [], social: [] };
const ZERO_SIGNALS: Record<TabKey, number> = { calendar: 0, goals: 0, growth: 0, social: 0 };

let routeSequence = 0;
function makeRoute(name: string, params: Record<string, string> = {}): Route {
  routeSequence += 1;
  return { key: `${name}-${routeSequence}`, name, params };
}

export interface TabBarConfig {
  variant?: keyof typeof TAB_BAR_HEIGHT;
  /** A raised action between the tabs, for apps built around one verb. */
  center?: { label: string; icon: LucideIcon; onPress: (nav: MobileNav) => void };
  badges?: Partial<Record<TabKey, string>>;
}

/**
 * A native-feeling app shell: four tabs from the production tab list, a
 * stack per tab that survives switching, push with edge-swipe back,
 * full-screen covers, one sheet at a time, and a dock above the tab bar.
 */
export function MobileApp({
  tab,
  onTabChange,
  tabBar = {},
  renderRoot,
  renderRoute,
  renderSheet,
  renderCover,
  accessory,
  checkInPrompt = true,
}: {
  tab: TabKey;
  onTabChange: (tab: TabKey) => void;
  tabBar?: TabBarConfig;
  renderRoot: (tab: TabKey) => ReactNode;
  renderRoute: (route: Route) => ReactNode;
  /** Return undefined to fall back to the shared sheet of that name. */
  renderSheet?: (route: Route) => ReactNode | undefined;
  renderCover?: (route: Route) => ReactNode;
  accessory?: ReactNode;
  checkInPrompt?: boolean;
}) {
  const { state, dispatch } = useStudy();
  const reduced = Boolean(useReducedMotion());
  const variant = tabBar.variant ?? "standard";
  const [stacks, setStacks] = useState(EMPTY_STACKS);
  const [signals, setSignals] = useState(ZERO_SIGNALS);
  const [visited, setVisited] = useState<TabKey[]>([tab]);
  const [sheet, setSheet] = useState<Route | null>(null);
  const [cover, setCover] = useState<Route | null>(null);
  const [menu, setMenu] = useState<MenuSpec | null>(null);
  const [toast, setToast] = useState<{ id: number; message: string; undo?: () => void } | null>(null);
  const [minimized, setMinimized] = useState(false);

  if (!visited.includes(tab)) setVisited([...visited, tab]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), TOAST_MS);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const selectTab = useCallback(
    (key: TabKey) => {
      haptic("selection");
      setMinimized(false);
      if (key !== tab) {
        onTabChange(key);
        return;
      }
      if (stacks[key].length > 0) setStacks((current) => ({ ...current, [key]: [] }));
      else setSignals((current) => ({ ...current, [key]: current[key] + 1 }));
    },
    [onTabChange, stacks, tab]
  );

  const nav = useMemo<MobileNav>(
    () => ({
      tab,
      selectTab,
      push: (name, params) => {
        setSheet(null);
        setStacks((current) => ({ ...current, [tab]: [...current[tab], makeRoute(name, params)] }));
      },
      pop: () => setStacks((current) => ({ ...current, [tab]: current[tab].slice(0, -1) })),
      present: (name, params) => {
        setSheet(null);
        setCover(makeRoute(name, params));
      },
      dismiss: () => setCover(null),
      openSheet: (name, params) => setSheet(makeRoute(name, params)),
      closeSheet: () => setSheet(null),
      toast: (message, undo) => {
        routeSequence += 1;
        setToast({ id: routeSequence, message, undo });
      },
      showMenu: (next) => setMenu(next),
    }),
    [selectTab, tab]
  );

  const onScroll = useCallback(
    (top: number, delta: number) => {
      if (variant !== "floating") return;
      if (top < 40 || delta < -8) setMinimized(false);
      else if (delta > 8) setMinimized(true);
    },
    [variant]
  );

  const drafts = draftCount(state);
  const showPrompt = checkInPrompt && state.checkIn === "pending";
  const dock = TAB_BAR_HEIGHT[variant] + (accessory ? ACCESSORY_HEIGHT : 0) + 8;
  const dockStack = (showPrompt ? PROMPT_HEIGHT : 0) + (drafts > 0 ? SAVE_BAR_HEIGHT : 0);
  const shellStyle = {
    "--mx-dock": `${dock}px`,
    "--mx-dock-stack": `${dockStack}px`,
    "--mx-tabbar-height": `${TAB_BAR_HEIGHT[variant]}px`,
  } as CSSProperties;

  return (
    <MobileNavContext.Provider value={nav}>
      <div className="absolute inset-0" style={shellStyle}>
        {APP_TABS.filter((item) => visited.includes(item.key)).map((item) => (
          <div key={item.key} className="mx-tab-pane" hidden={item.key !== tab}>
            <ScreenFrameContext.Provider
              value={{ kind: "root", back: () => {}, scrollSignal: signals[item.key], onScroll }}
            >
              <div className="absolute inset-0" inert={stacks[item.key].length > 0}>
                {renderRoot(item.key)}
              </div>
            </ScreenFrameContext.Provider>
            <AnimatePresence initial={false}>
              {stacks[item.key].map((route, index) => (
                <PushedScreen
                  key={route.key}
                  covered={index < stacks[item.key].length - 1}
                  reduced={reduced}
                  onPop={nav.pop}
                  frame={{ kind: "push", back: nav.pop, scrollSignal: 0, onScroll }}
                >
                  {renderRoute(route)}
                </PushedScreen>
              ))}
            </AnimatePresence>
          </div>
        ))}

        <div className="mx-dock">
          {showPrompt ? (
            <CheckInPrompt
              onOpen={() => {
                dispatch({ type: "check-in", value: "opened" });
                nav.openSheet("check-in");
              }}
              onSkip={() => dispatch({ type: "check-in", value: "skipped" })}
            />
          ) : null}
          {drafts > 0 ? (
            <SaveBar
              count={drafts}
              onCancel={() => dispatch({ type: "discard" })}
              onSave={() => {
                dispatch({ type: "save" });
                haptic("success");
                nav.toast(`Plan saved · ${drafts} ${drafts === 1 ? "change" : "changes"}`);
              }}
            />
          ) : null}
          {accessory}
        </div>

        <TabBar
          variant={variant}
          tab={tab}
          minimized={variant === "floating" && minimized}
          onSelect={selectTab}
          badges={tabBar.badges}
          center={tabBar.center ? { ...tabBar.center, onPress: () => tabBar.center?.onPress(nav) } : undefined}
        />

        <AnimatePresence>
          {cover ? (
            <motion.div
              key={cover.key}
              className="mx-cover"
              style={{ "--mx-dock": "0px" } as CSSProperties}
              initial={reduced ? { opacity: 0 } : { y: "100%" }}
              animate={reduced ? { opacity: 1 } : { y: 0 }}
              exit={reduced ? { opacity: 0 } : { y: "100%" }}
              transition={COVER_SPRING}
            >
              <ScreenFrameContext.Provider value={{ kind: "cover", back: nav.dismiss, scrollSignal: 0 }}>
                {renderCover?.(cover)}
              </ScreenFrameContext.Provider>
            </motion.div>
          ) : null}
        </AnimatePresence>

        {sheet ? <Fragment key={sheet.key}>{renderSheet?.(sheet) ?? <SharedSheet route={sheet} />}</Fragment> : null}

        <AnimatePresence>
          {toast ? (
            <motion.div
              key={toast.id}
              className="mx-toast"
              initial={reduced ? { opacity: 0 } : { y: 16, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ opacity: 0 }}
            >
              <div role="status" className="mx-floating flex min-h-12 items-center gap-2 py-1.5 pl-4 pr-1.5 text-[15px]">
                <span className="min-w-0 flex-1">{toast.message}</span>
                {toast.undo ? (
                  <button
                    type="button"
                    onClick={() => {
                      toast.undo?.();
                      setToast(null);
                    }}
                    className="mx-press h-9 rounded-full px-3 font-semibold"
                  >
                    Undo
                  </button>
                ) : null}
              </div>
            </motion.div>
          ) : null}
        </AnimatePresence>

        <AnimatePresence>
          {menu ? <ContextMenuLayer key="menu" menu={menu} onClose={() => setMenu(null)} /> : null}
        </AnimatePresence>
      </div>
    </MobileNavContext.Provider>
  );
}

function PushedScreen({
  children,
  covered,
  reduced,
  onPop,
  frame,
}: {
  children: ReactNode;
  covered: boolean;
  reduced: boolean;
  onPop: () => void;
  frame: ScreenFrame;
}) {
  const controls = useDragControls();
  return (
    <motion.div
      className="mx-pushed absolute inset-0"
      initial={reduced ? { opacity: 0 } : { x: "100%" }}
      animate={reduced ? { opacity: 1 } : { x: 0 }}
      exit={reduced ? { opacity: 0 } : { x: "100%" }}
      transition={PUSH_SPRING}
      drag={reduced ? false : "x"}
      dragListener={false}
      dragControls={controls}
      dragConstraints={{ left: 0, right: 0 }}
      dragElastic={{ left: 0, right: 1 }}
      dragMomentum={false}
      onDragEnd={(_, info) => {
        if (info.offset.x > 110 || info.velocity.x > 520) onPop();
      }}
      inert={covered}
    >
      <ScreenFrameContext.Provider value={frame}>{children}</ScreenFrameContext.Provider>
      {reduced ? null : <div aria-hidden className="mx-edge" onPointerDown={(event) => controls.start(event)} />}
    </motion.div>
  );
}

function CheckInPrompt({ onOpen, onSkip }: { onOpen: () => void; onSkip: () => void }) {
  return (
    <div className="mx-floating flex items-center gap-3 py-2 pl-4 pr-2" role="region" aria-label="Daily check-in">
      <Sunrise className="size-5 shrink-0 text-muted-foreground" aria-hidden />
      <div className="min-w-0 flex-1 leading-tight">
        <div className="text-[15px] font-semibold">Daily check-in</div>
        <div className="truncate text-[13px] text-muted-foreground">
          {formatDate(CHECK_IN_RANGE.from, "EEEE")} and {formatDate(CHECK_IN_RANGE.to, "EEEE")} in a minute
        </div>
      </div>
      <button type="button" onClick={onSkip} className="mx-press h-9 rounded-full px-3 text-[14px] text-muted-foreground">
        Skip
      </button>
      <button
        type="button"
        onClick={onOpen}
        className="mx-press h-9 rounded-full bg-primary px-4 text-[14px] font-semibold text-primary-foreground"
      >
        Open
      </button>
    </div>
  );
}

function TabBar({
  variant,
  tab,
  minimized,
  onSelect,
  badges,
  center,
}: {
  variant: keyof typeof TAB_BAR_HEIGHT;
  tab: TabKey;
  minimized: boolean;
  onSelect: (tab: TabKey) => void;
  badges?: Partial<Record<TabKey, string>>;
  center?: { label: string; icon: LucideIcon; onPress: () => void };
}) {
  const tabs = minimized ? APP_TABS.filter((item) => item.key === tab) : APP_TABS;
  const buttons = tabs.map((item) => (
    <TabButton
      key={item.key}
      item={item}
      active={item.key === tab}
      badge={badges?.[item.key]}
      floating={variant === "floating"}
      onPress={() => onSelect(item.key)}
    />
  ));
  if (variant === "center" && center && !minimized) {
    const CenterIcon = center.icon;
    buttons.splice(
      2,
      0,
      <button
        key="center"
        type="button"
        onClick={() => {
          haptic("impact");
          center.onPress();
        }}
        className="mx-press -mt-4 flex flex-col items-center gap-1"
      >
        <span className="flex size-[52px] items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg">
          <CenterIcon className="size-6" aria-hidden />
        </span>
        <span className="text-[11px] leading-none text-muted-foreground">{center.label}</span>
      </button>
    );
  }
  return (
    <nav aria-label="Tabs" className="mx-tabbar" data-variant={variant} data-minimized={minimized}>
      {buttons}
    </nav>
  );
}

function TabButton({
  item,
  active,
  badge,
  floating,
  onPress,
}: {
  item: AppTab;
  active: boolean;
  badge?: string;
  floating: boolean;
  onPress: () => void;
}) {
  const Icon = item.icon;
  return (
    <button
      type="button"
      onClick={onPress}
      aria-label={badge ? `${item.label}, ${badge} new` : item.label}
      aria-current={active ? "page" : undefined}
      className={cn(
        "mx-press relative flex flex-col items-center justify-center gap-1",
        floating ? cn("h-[52px] rounded-full", active && "bg-selection text-selection-foreground") : "h-[46px]"
      )}
    >
      <span
        className={cn(
          "relative flex h-7 w-14 items-center justify-center rounded-full transition-colors duration-200",
          !floating && active && "bg-selection text-selection-foreground",
          !active && "text-muted-foreground"
        )}
      >
        <Icon className="size-[21px]" />
        {badge ? (
          <span className="absolute -top-1 right-1.5 min-w-[18px] rounded-full bg-primary px-1 text-center text-[11px] font-semibold leading-[18px] text-primary-foreground">
            {badge}
          </span>
        ) : null}
      </span>
      <span
        className={cn(
          "text-[11px] leading-none",
          active ? cn("font-semibold", !floating && "text-foreground") : "text-muted-foreground"
        )}
      >
        {item.label}
      </span>
    </button>
  );
}
