import type { ComponentType } from "react";
import { DialsConcept } from "@/features/ux-mobile/concepts/dials/dials-app";
import { PathConcept } from "@/features/ux-mobile/concepts/path/path-app";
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
};
