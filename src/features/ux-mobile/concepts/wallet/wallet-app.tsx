"use client";

import { WalletAgenda } from "@/features/ux-mobile/concepts/wallet/wallet-agenda";
import { WalletCommunity } from "@/features/ux-mobile/concepts/wallet/wallet-community";
import { WalletGoalScreen, WalletGoals } from "@/features/ux-mobile/concepts/wallet/wallet-goals";
import { WalletGrowth, WalletStatementScreen } from "@/features/ux-mobile/concepts/wallet/wallet-growth";
import { PersonScreen } from "@/features/ux-mobile/kit/blocks";
import { MobileApp } from "@/features/ux-mobile/kit/nav";
import type { Route, TabKey } from "@/features/ux-mobile/kit/nav-context";
import type { ConceptProps } from "@/features/ux-mobile/registry";

function renderRoot(tab: TabKey) {
  switch (tab) {
    case "calendar":
      return <WalletAgenda />;
    case "goals":
      return <WalletGoals />;
    case "growth":
      return <WalletGrowth />;
    case "social":
      return <WalletCommunity />;
  }
}

function renderRoute(route: Route) {
  switch (route.name) {
    case "goal":
      return <WalletGoalScreen goalId={route.params.id} />;
    case "statement":
      return <WalletStatementScreen month={route.params.month} />;
    case "person":
      return <PersonScreen personId={route.params.id} />;
    default:
      return null;
  }
}

export function WalletConcept({ tab, onTabChange, compact }: ConceptProps) {
  return (
    <MobileApp
      tab={tab}
      onTabChange={onTabChange}
      checkInPrompt={!compact}
      renderRoot={renderRoot}
      renderRoute={renderRoute}
    />
  );
}
