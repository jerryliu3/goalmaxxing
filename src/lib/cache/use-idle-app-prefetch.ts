"use client";

import { useEffect } from "react";
import { buildAppTabs } from "@/components/navigation/tabs";
import { withHrefPrefix } from "@/lib/navigation/demo-path";
import { useAppRouter } from "@/lib/navigation/use-app-router";

function prefetchAppTabModules() {
  void import("@/features/planner/calendar-page-shell");
  void import("@/features/growth/growth-page");
  void import("@/features/social/social-surface");
  void import("@/features/goals/goals-destination");
}

export function useIdleAppPrefetch({
  userId,
  partnerId,
  hrefPrefix,
}: {
  userId: string;
  partnerId: string | null;
  hrefPrefix?: string;
}) {
  void userId;
  void partnerId;
  const router = useAppRouter();

  useEffect(() => {
    const tabs = buildAppTabs(hrefPrefix ? { hrefPrefix } : undefined);
    for (const tab of tabs) {
      void router.prefetch(tab.href);
    }
    void router.prefetch(withHrefPrefix("/calendar?view=day", hrefPrefix));
    prefetchAppTabModules();
  }, [hrefPrefix, router]);
}
