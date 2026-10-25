"use client";

import Link from "next/link";
import { useState, type CSSProperties } from "react";
import { ChevronLeft, ChevronRight, RotateCcw } from "lucide-react";
import { APP_TABS } from "@/components/navigation/tabs";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { MOBILE_CONCEPTS, type MobileConceptMeta } from "@/features/ux-mobile/catalog";
import { PhoneFrame } from "@/features/ux-mobile/kit/device";
import type { TabKey } from "@/features/ux-mobile/kit/nav-context";
import { MOBILE_CONCEPT_VIEWS } from "@/features/ux-mobile/registry";
import { StudyProvider } from "@/features/ux-mobile/study-state";

const TAB_OPTIONS = APP_TABS.map((tab) => ({ value: tab.key, label: tab.label }));

/** On a phone the study bar sits above a full-bleed app; wider screens get a framed device and a brief. */
export function MobileConceptPage({ slug, initialTab }: { slug: string; initialTab: TabKey }) {
  const index = MOBILE_CONCEPTS.findIndex((concept) => concept.slug === slug);
  const concept = MOBILE_CONCEPTS[index];
  const previous = MOBILE_CONCEPTS[(index - 1 + MOBILE_CONCEPTS.length) % MOBILE_CONCEPTS.length];
  const next = MOBILE_CONCEPTS[(index + 1) % MOBILE_CONCEPTS.length];
  const View = MOBILE_CONCEPT_VIEWS[slug];
  const [tab, setTab] = useState(initialTab);
  const [run, setRun] = useState(0);

  const selectTab = (value: TabKey) => {
    setTab(value);
    window.history.replaceState(null, "", `?tab=${value}`);
  };

  return (
    <main
      className="min-h-dvh bg-background text-foreground"
      style={{ "--mx-chrome-offset": "44px" } as CSSProperties}
    >
      <nav aria-label="Study" className="flex h-11 items-center gap-1 px-2 sm:hidden">
        <Link href="/ux/mobile" className="flex h-11 items-center gap-0.5 px-1 text-sm font-medium text-muted-foreground">
          <ChevronLeft aria-hidden className="size-4" />
          Concepts
        </Link>
        <p className="min-w-0 flex-1 truncate text-center text-sm font-semibold">
          {concept.number} · {concept.name}
        </p>
        <ConceptStep concept={previous} direction="previous" />
        <ConceptStep concept={next} direction="next" />
      </nav>

      <div className="sm:mx-auto sm:flex sm:max-w-6xl sm:items-start sm:justify-center sm:gap-14 sm:px-6 sm:py-10">
        <div className="sm:sticky sm:top-10 sm:shrink-0">
          <StudyProvider key={run}>
            <PhoneFrame label={`${concept.name} prototype`}>
              <View tab={tab} onTabChange={selectTab} />
            </PhoneFrame>
          </StudyProvider>
        </div>

        <aside aria-label={`About ${concept.name}`} className="hidden max-w-md flex-1 pt-2 sm:block">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">
            <Link href="/ux/mobile" className="hover:text-foreground">
              Mobile-first study
            </Link>
            <span>
              {concept.number} of {String(MOBILE_CONCEPTS.length).padStart(2, "0")}
            </span>
          </div>
          <h1 className="mt-5 font-display text-5xl font-semibold tracking-tight">{concept.name}</h1>
          <p className="mt-2 text-sm text-muted-foreground">Inspired by {concept.inspiredBy}</p>
          <p className="mt-5 text-lg leading-relaxed">{concept.idea}</p>

          <dl className="mt-6 grid gap-3 border-t border-border pt-5 text-sm">
            <BriefFact term="Chrome" value={concept.chrome} />
            <BriefFact term="Nesting" value={concept.nesting} />
          </dl>

          <section aria-labelledby="concept-tabs" className="mt-8">
            <h2 id="concept-tabs" className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">
              Tabs
            </h2>
            <SegmentedControl
              label="Prototype tab"
              options={TAB_OPTIONS}
              value={tab}
              onChange={selectTab}
              className="mt-3 w-full"
            />
            <p className="mt-3 text-sm leading-relaxed">{concept.tabs[tab]}</p>
          </section>

          <section aria-labelledby="concept-try" className="mt-8">
            <h2 id="concept-try" className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">
              Try this
            </h2>
            <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm leading-relaxed">
              {concept.tryThis.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ol>
          </section>

          <section aria-labelledby="concept-risk" className="mt-8">
            <h2 id="concept-risk" className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">
              Risk
            </h2>
            <p className="mt-3 text-sm leading-relaxed">{concept.risk}</p>
          </section>

          <div className="mt-10 flex items-center gap-2 border-t border-border pt-5">
            <button
              type="button"
              onClick={() => setRun((value) => value + 1)}
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-muted px-4 text-sm font-medium"
            >
              <RotateCcw aria-hidden className="size-4" />
              Reset prototype
            </button>
            <span className="flex-1" />
            <ConceptStep concept={previous} direction="previous" />
            <ConceptStep concept={next} direction="next" />
          </div>
        </aside>
      </div>
    </main>
  );
}

function BriefFact({ term, value }: { term: string; value: string }) {
  return (
    <div className="grid grid-cols-[5.5rem_1fr] gap-3">
      <dt className="font-medium text-muted-foreground">{term}</dt>
      <dd>{value}</dd>
    </div>
  );
}

function ConceptStep({ concept, direction }: { concept: MobileConceptMeta; direction: "previous" | "next" }) {
  const Icon = direction === "previous" ? ChevronLeft : ChevronRight;
  return (
    <Link
      href={`/ux/mobile/${concept.slug}`}
      aria-label={`${direction === "previous" ? "Previous" : "Next"} concept: ${concept.name}`}
      className="grid size-11 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground sm:size-9"
    >
      <Icon aria-hidden className="size-5" />
    </Link>
  );
}
