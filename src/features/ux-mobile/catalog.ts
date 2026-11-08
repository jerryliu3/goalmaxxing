import type { AppTab } from "@/components/navigation/tabs";

export interface MobileConceptScores {
  firstViewport: number;
  planning: number;
  glance: number;
  engagement: number;
  discoverability: number;
  build: number;
  locks: number;
}

/** Plain data for the index and route metadata; components live in the registry. */
export interface MobileConceptMeta {
  slug: string;
  number: string;
  name: string;
  inspiredBy: string;
  idea: string;
  chrome: string;
  nesting: string;
  tabs: Record<AppTab["key"], string>;
  tryThis: string[];
  risk: string;
  scores: MobileConceptScores;
}

export const SCORE_LABELS: Record<keyof MobileConceptScores, string> = {
  firstViewport: "Job in first viewport",
  planning: "Planning power",
  glance: "Glanceability",
  engagement: "Healthy engagement",
  discoverability: "Discoverability",
  build: "Build in Expo",
  locks: "Fits current locks",
};

export const MOBILE_CONCEPTS: MobileConceptMeta[] = [];
