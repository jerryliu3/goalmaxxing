"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { ToggleSwitch } from "@/components/ui/toggle-switch";
import { challengeSummary, formatNumber } from "@/features/ux-mobile/kit/blocks";
import { Ring, Sparkline } from "@/features/ux-mobile/kit/charts";
import { categoryInk } from "@/features/ux-mobile/kit/color";
import { useMobileNav } from "@/features/ux-mobile/kit/nav-context";
import { ListGroup, ListRow, Tile } from "@/features/ux-mobile/kit/primitives";
import { Sheet } from "@/features/ux-mobile/kit/sheet";
import { challenges, levelProgress, records, STUDY_PARTNER, weeklyXp } from "@/features/ux-mobile/model";
import { useStudy } from "@/features/ux-mobile/study-state";

const DASHBOARD_CARDS = [
  { key: "streak", label: "Day streak" },
  { key: "xp", label: "XP this week" },
  { key: "partner", label: "Maya's week" },
  { key: "level", label: "Level" },
  { key: "challenge", label: "Top challenge" },
] as const;

type CardKey = (typeof DASHBOARD_CARDS)[number]["key"];

const DashboardContext = createContext<{ shown: CardKey[]; toggle: (key: CardKey) => void } | null>(null);

/** Which cards sit under the dials; shared by the Agenda and its edit sheet. */
export function DashboardProvider({ children }: { children: ReactNode }) {
  const [shown, setShown] = useState<CardKey[]>(["streak", "xp", "partner"]);
  const toggle = (key: CardKey) =>
    setShown((current) =>
      DASHBOARD_CARDS.map((card) => card.key).filter((item) =>
        item === key ? !current.includes(key) : current.includes(item)
      )
    );
  return <DashboardContext.Provider value={{ shown, toggle }}>{children}</DashboardContext.Provider>;
}

function useDashboard() {
  const dashboard = useContext(DashboardContext);
  if (!dashboard) throw new Error("useDashboard must be used inside DashboardProvider");
  return dashboard;
}

export function DashboardGrid() {
  const { shown } = useDashboard();
  if (shown.length === 0) {
    return <p className="px-4 text-[15px] text-muted-foreground">Nothing pinned. Tap Edit to add cards.</p>;
  }
  return (
    <div className="mx-4 grid grid-cols-2 gap-2">
      {shown.map((key) => (
        <DashboardCard key={key} card={key} />
      ))}
    </div>
  );
}

function DashboardCard({ card }: { card: CardKey }) {
  const { state } = useStudy();
  const nav = useMobileNav();
  const label = DASHBOARD_CARDS.find((item) => item.key === card)!.label;
  const shell = "h-[124px] bg-card p-3.5";

  switch (card) {
    case "streak": {
      const stats = records(state);
      return (
        <Tile label={`${label}: ${stats.currentStreakDays} days`} onPress={() => nav.push("trend", { metric: "active" })} className={shell}>
          <CardHead>{label}</CardHead>
          <div className="type-figure mt-2 text-[34px] leading-none tabular-nums">{stats.currentStreakDays}</div>
          <div className="mt-1.5 text-[13px] text-muted-foreground">Best {stats.bestStreakDays} days</div>
        </Tile>
      );
    }
    case "xp": {
      const weeks = weeklyXp(state, 8);
      const current = weeks[weeks.length - 1].xp;
      return (
        <Tile label={`${label}: ${formatNumber(current)} XP`} onPress={() => nav.push("trend", { metric: "xp" })} className={shell}>
          <CardHead>{label}</CardHead>
          <div className="type-figure mt-2 text-[28px] leading-none tabular-nums">{formatNumber(current)}</div>
          <Sparkline values={weeks.map((week) => week.xp)} width={120} height={30} className="mt-2.5" label="XP, last 8 weeks" />
        </Tile>
      );
    }
    case "partner":
      return (
        <Tile
          label={`${label}: ${STUDY_PARTNER.weekDone} of ${STUDY_PARTNER.weekPlanned}`}
          onPress={() => nav.push("person", { id: STUDY_PARTNER.id })}
          className={shell}
        >
          <CardHead>{label}</CardHead>
          <div className="mt-2 flex items-center gap-3">
            <Ring
              value={STUDY_PARTNER.weekDone}
              target={STUDY_PARTNER.weekPlanned}
              size={52}
              stroke={6}
              color={categoryInk(STUDY_PARTNER.category)}
              label={`${STUDY_PARTNER.name} this week`}
            >
              <span className="text-[13px] font-semibold">{STUDY_PARTNER.initials}</span>
            </Ring>
            <span className="type-stat text-[20px] tabular-nums">
              {STUDY_PARTNER.weekDone}/{STUDY_PARTNER.weekPlanned}
            </span>
          </div>
        </Tile>
      );
    case "level": {
      const level = levelProgress(state);
      return (
        <Tile label={`Level ${level.level}`} onPress={() => nav.openSheet("profile")} className={shell}>
          <CardHead>{label}</CardHead>
          <div className="mt-2 flex items-center gap-3">
            <Ring value={level.value} target={level.target} size={52} stroke={6} label={`Level ${level.level} progress`}>
              <span className="text-[15px] font-semibold">{level.level}</span>
            </Ring>
            <span className="text-[13px] leading-tight text-muted-foreground">
              {formatNumber(level.target - level.value)} XP to go
            </span>
          </div>
        </Tile>
      );
    }
    case "challenge": {
      const top = challenges(state).find((challenge) => challenge.joined);
      return (
        <Tile label={top ? `${top.title}: ${challengeSummary(top)}` : label} onPress={() => nav.selectTab("social")} className={shell}>
          <CardHead>{label}</CardHead>
          <div className="type-item mt-2 line-clamp-2 text-[15px] leading-snug">{top?.title ?? "Join one in Community"}</div>
          {top ? <div className="mt-1 line-clamp-2 text-[12px] text-muted-foreground">{challengeSummary(top)}</div> : null}
        </Tile>
      );
    }
  }
}

function CardHead({ children }: { children: ReactNode }) {
  return <div className="text-[13px] font-medium text-muted-foreground">{children}</div>;
}

export function DashboardSheet() {
  const { shown, toggle } = useDashboard();
  return (
    <Sheet title="Edit dashboard" subtitle="Pick the cards under your dials">
      <ListGroup className="mx-0 mt-1 bg-muted/50">
        {DASHBOARD_CARDS.map((card) => (
          <ListRow
            key={card.key}
            title={card.label}
            trailing={
              <ToggleSwitch checked={shown.includes(card.key)} onChange={() => toggle(card.key)} title={`Show ${card.label}`}>
                <span className="sr-only">Show {card.label}</span>
              </ToggleSwitch>
            }
          />
        ))}
      </ListGroup>
    </Sheet>
  );
}
