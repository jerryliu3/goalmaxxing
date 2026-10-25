import type { ComponentType } from "react";
import { BentoConcept } from "@/features/ux-mobile/concepts/bento/bento-app";
import { DeckConcept } from "@/features/ux-mobile/concepts/deck/deck-app";
import { DialsConcept } from "@/features/ux-mobile/concepts/dials/dials-app";
import { ItineraryConcept } from "@/features/ux-mobile/concepts/itinerary/itinerary-app";
import { PathConcept } from "@/features/ux-mobile/concepts/path/path-app";
import { RecordConcept } from "@/features/ux-mobile/concepts/record/record-app";
import { ShelvesConcept } from "@/features/ux-mobile/concepts/shelves/shelves-app";
import { TerrainConcept } from "@/features/ux-mobile/concepts/terrain/terrain-app";
import { TimelineConcept } from "@/features/ux-mobile/concepts/timeline/timeline-app";
import { WalletConcept } from "@/features/ux-mobile/concepts/wallet/wallet-app";
import type { TabKey } from "@/features/ux-mobile/kit/nav-context";

export interface ConceptProps {
  tab: TabKey;
  onTabChange: (tab: TabKey) => void;
  /** Side-by-side comparisons hide the check-in prompt. */
  compact?: boolean;
}

/** One app per concept slug in `MOBILE_CONCEPTS`. */
export const MOBILE_CONCEPT_VIEWS: Record<string, ComponentType<ConceptProps>> = {
  path: PathConcept,
  dials: DialsConcept,
  record: RecordConcept,
  shelves: ShelvesConcept,
  terrain: TerrainConcept,
  itinerary: ItineraryConcept,
  bento: BentoConcept,
  deck: DeckConcept,
  timeline: TimelineConcept,
  wallet: WalletConcept,
};
