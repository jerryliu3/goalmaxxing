"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { coachContextSchema, type CoachContext, type CoachPage } from "@cadence/shared/coach";
import { getJson } from "@/lib/api/client";
import { subscribePlannerTabCacheInvalidation } from "@/lib/cache/planner-tab-cache";
import { toLocalDateString } from "@/lib/dates/day";
import { createClient } from "@/lib/supabase/client";

const COACH_FACTS_RESUME_COOLDOWN_MS = 5 * 60 * 1000;

export function useCoachFacts(userId: string, page: CoachPage, enabled = true) {
  const [facts, setFacts] = useState<CoachContext | null>(null);
  const [freshness, setFreshness] = useState<"refreshing" | "fresh" | "stale">("refreshing");
  const [revision, setRevision] = useState(0);
  const lastLoadedAtRef = useRef(0);
  const lastLoadedDateRef = useRef<string | null>(null);
  const refresh = useCallback(() => setRevision(value => value + 1), []);
  const pageKey = JSON.stringify(page);
  useEffect(() => {
    if (!enabled) return;
    let scheduled: ReturnType<typeof setTimeout> | undefined;
    const invalidate = () => { clearTimeout(scheduled); scheduled = setTimeout(refresh, 150); };
    const unsubscribe = subscribePlannerTabCacheInvalidation(invalidate);
    const supabase = createClient();
    const channel = supabase.channel(`coach-context:${userId}`).on("postgres_changes", {
      event: "*", schema: "public", table: "coach_context_versions", filter: `owner_id=eq.${userId}`,
    }, invalidate).subscribe();
    const resume = () => {
      if (document.hidden) return;
      const today = toLocalDateString();
      const elapsed = Date.now() - lastLoadedAtRef.current;
      if (lastLoadedDateRef.current === today && elapsed < COACH_FACTS_RESUME_COOLDOWN_MS) {
        return;
      }
      refresh();
    };
    window.addEventListener("focus", resume);
    window.addEventListener("online", resume);
    document.addEventListener("visibilitychange", resume);
    // Catches local-day rollover while visible without polling every 60s.
    const interval = window.setInterval(() => {
      if (!document.hidden && lastLoadedDateRef.current !== toLocalDateString()) {
        refresh();
      }
    }, 60000);
    return () => {
      unsubscribe(); clearTimeout(scheduled); void supabase.removeChannel(channel); window.clearInterval(interval);
      window.removeEventListener("focus", resume); window.removeEventListener("online", resume);
      document.removeEventListener("visibilitychange", resume);
    };
  }, [enabled, userId, refresh]);
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    setFreshness("refreshing");
    void getJson<{ context: unknown }>(`/api/coach/context?page=${encodeURIComponent(pageKey)}`, { signal: controller.signal })
      .then(result => {
        if (!controller.signal.aborted) {
          lastLoadedAtRef.current = Date.now();
          lastLoadedDateRef.current = toLocalDateString();
          setFacts(coachContextSchema.parse(result.context));
          setFreshness("fresh");
        }
      })
      .catch(() => { if (!controller.signal.aborted) setFreshness("stale"); });
    return () => controller.abort();
  }, [enabled, pageKey, revision]);
  return { facts, freshness, refresh };
}
