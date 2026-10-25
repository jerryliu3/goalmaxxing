"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowUpRight } from "lucide-react";
import { APP_TABS } from "@/components/navigation/tabs";
import { SegmentedControl } from "@/components/ui/segmented-control";
import {
  MOBILE_CONCEPTS,
  SCORE_LABELS,
  type MobileConceptMeta,
  type MobileConceptScores,
} from "@/features/ux-mobile/catalog";
import { PhoneFrame } from "@/features/ux-mobile/kit/device";
import type { TabKey } from "@/features/ux-mobile/kit/nav-context";
import { MOBILE_PRINCIPLES } from "@/features/ux-mobile/principles";
import { MOBILE_CONCEPT_VIEWS } from "@/features/ux-mobile/registry";
import { StudyProvider } from "@/features/ux-mobile/study-state";
import { useMediaQuery } from "@/lib/ui/use-media-query";

const TAB_OPTIONS = APP_TABS.map((tab) => ({ value: tab.key, label: tab.label }));
const SCORE_KEYS = Object.keys(SCORE_LABELS) as (keyof MobileConceptScores)[];
const MINI_SCALE = 0.5;
const FRAME = { width: 409, height: 868 };

export function MobileIndex() {
  const [view, setView] = useState<"concepts" | "tabs">("concepts");
  const [tab, setTab] = useState<TabKey>("calendar");

  return (
    <main className="min-h-dvh bg-background text-foreground">
      <header className="px-5 pb-12 pt-8 sm:px-8">
        <div className="mx-auto max-w-6xl">
          <div className="flex items-center justify-between gap-3 border-b border-border pb-4">
            <p className="text-xs font-semibold uppercase tracking-[0.2em]">Goalmaxxing / Mobile-first study</p>
            <Link href="/ux" className="text-xs font-semibold text-muted-foreground hover:text-foreground">
              UX labs
            </Link>
          </div>
          <p className="mt-10 text-sm font-medium text-muted-foreground">
            Exploratory · not a lock · Spatial Plan stays the leading direction
          </p>
          <h1 className="mt-4 max-w-4xl font-display text-[clamp(2.4rem,7vw,5.5rem)] font-semibold leading-[0.92] tracking-tight">
            What if Goalmaxxing were designed for the phone first?
          </h1>
          <p className="mt-6 max-w-2xl text-lg leading-relaxed text-muted-foreground">
            Ten apps built from the same Thursday — Deep work done at 6:30, Tempo run at 7:30, Strength slipped on
            Tuesday — each with Agenda, Goals, Growth and Community, real stacks, sheets and gestures. Open one on
            your phone; it fills the screen. The reasoning is in{" "}
            <code className="text-sm">docs/ux/goalmaxxing-mobile-first-study.md</code>.
          </p>
        </div>
      </header>

      <section aria-labelledby="mobile-concepts" className="border-t border-border px-5 py-12 sm:px-8">
        <div className="mx-auto max-w-6xl">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <h2 id="mobile-concepts" className="font-display text-3xl font-semibold tracking-tight">
              Ten concepts
            </h2>
            <SegmentedControl
              label="Browse concepts"
              options={[
                { value: "concepts", label: "By concept" },
                { value: "tabs", label: "By tab" },
              ]}
              value={view}
              onChange={setView}
            />
          </div>
          {view === "concepts" ? <ConceptGrid /> : <TabComparison tab={tab} onTabChange={setTab} />}
        </div>
      </section>

      <section aria-labelledby="mobile-principles" className="border-t border-border px-5 py-12 sm:px-8">
        <div className="mx-auto max-w-6xl">
          <h2 id="mobile-principles" className="font-display text-3xl font-semibold tracking-tight">
            Twelve principles
          </h2>
          <ol className="mt-8 grid gap-x-8 gap-y-6 sm:grid-cols-2 lg:grid-cols-3">
            {MOBILE_PRINCIPLES.map((principle, index) => (
              <li key={principle.title} className="text-sm leading-relaxed">
                <p className="font-semibold">
                  {index + 1}. {principle.title}
                </p>
                {principle.detail ? <p className="mt-1 text-muted-foreground">{principle.detail}</p> : null}
                <p className="mt-1 italic text-muted-foreground">Test: {principle.test}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section aria-labelledby="mobile-compare" className="border-t border-border px-5 py-12 sm:px-8">
        <div className="mx-auto max-w-6xl">
          <h2 id="mobile-compare" className="font-display text-3xl font-semibold tracking-tight">
            Comparison
          </h2>
          <p className="mt-2 text-sm text-muted-foreground">Judgment scores from 1 (weak) to 5 (strong).</p>
          <ScoreTable />
        </div>
      </section>
    </main>
  );
}

function ConceptGrid() {
  return (
    <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {MOBILE_CONCEPTS.map((concept) => (
        <li key={concept.slug}>
          <Link
            href={`/ux/mobile/${concept.slug}`}
            aria-label={`Open ${concept.name}`}
            className="flex h-full flex-col rounded-[14px] border border-border bg-card p-5 transition-colors hover:border-foreground/30"
          >
            <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
              {concept.number} · {concept.inspiredBy}
            </p>
            <h3 className="mt-2 font-display text-2xl font-semibold tracking-tight">{concept.name}</h3>
            <p className="mt-3 text-sm leading-relaxed">{concept.idea}</p>
            <p className="mt-3 flex-1 text-sm leading-relaxed text-muted-foreground">{concept.nesting}</p>
            <span className="mt-5 inline-flex items-center gap-1 text-sm font-semibold">
              Open
              <ArrowUpRight aria-hidden className="size-4" />
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function TabComparison({ tab, onTabChange }: { tab: TabKey; onTabChange: (tab: TabKey) => void }) {
  const wide = useMediaQuery("(min-width: 640px)");
  const label = APP_TABS.find((item) => item.key === tab)?.label ?? "";

  return (
    <div className="mt-8">
      <SegmentedControl label="Compare tab" options={TAB_OPTIONS} value={tab} onChange={onTabChange} />
      <ul className={wide ? "mt-8 grid grid-cols-[repeat(auto-fill,minmax(205px,1fr))] gap-x-4 gap-y-8" : "mt-6 divide-y divide-border"}>
        {MOBILE_CONCEPTS.map((concept) => (
          <li key={concept.slug} className={wide ? "relative flex flex-col items-center gap-3 text-center" : "relative py-4"}>
            {wide ? <MiniPhone concept={concept} tab={tab} /> : null}
            <div>
              <Link
                href={`/ux/mobile/${concept.slug}?tab=${tab}`}
                aria-label={`Open ${concept.name} on ${label}`}
                className="text-sm font-semibold after:absolute after:inset-0"
              >
                {concept.number} · {concept.name}
              </Link>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{concept.tabs[tab]}</p>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function MiniPhone({ concept, tab }: { concept: MobileConceptMeta; tab: TabKey }) {
  const View = MOBILE_CONCEPT_VIEWS[concept.slug];
  return (
    <div className="overflow-hidden" style={{ width: FRAME.width * MINI_SCALE, height: FRAME.height * MINI_SCALE }}>
      <div
        inert
        aria-hidden
        className="pointer-events-none origin-top-left"
        style={{ width: FRAME.width, height: FRAME.height, transform: `scale(${MINI_SCALE})` }}
      >
        <StudyProvider>
          <PhoneFrame fixed>
            <View tab={tab} onTabChange={() => {}} compact />
          </PhoneFrame>
        </StudyProvider>
      </div>
    </div>
  );
}

function ScoreTable() {
  return (
    <div className="mt-6 overflow-x-auto">
      <table className="w-full min-w-[720px] border-collapse text-sm">
        <thead>
          <tr className="border-b border-border text-left text-xs text-muted-foreground">
            <th scope="col" className="py-2 pr-4 font-medium">
              Concept
            </th>
            {SCORE_KEYS.map((key) => (
              <th key={key} scope="col" className="px-2 py-2 font-medium">
                {SCORE_LABELS[key]}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {MOBILE_CONCEPTS.map((concept) => (
            <tr key={concept.slug} className="border-b border-border">
              <th scope="row" className="py-2.5 pr-4 text-left font-semibold">
                <Link href={`/ux/mobile/${concept.slug}`} className="hover:underline">
                  {concept.name}
                </Link>
              </th>
              {SCORE_KEYS.map((key) => (
                <td key={key} className="px-2 py-2.5">
                  <ScoreCell value={concept.scores[key]} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ScoreCell({ value }: { value: number }) {
  return (
    <span className="inline-flex items-center gap-2">
      <span className="w-3 tabular-nums">{value}</span>
      <span aria-hidden className="flex gap-0.5">
        {Array.from({ length: 5 }, (_, index) => (
          <span key={index} className={index < value ? "size-1.5 rounded-full bg-foreground" : "size-1.5 rounded-full bg-muted"} />
        ))}
      </span>
    </span>
  );
}
