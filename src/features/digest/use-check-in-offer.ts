"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { digestPayloadSchema, type DigestPayload } from "@cadence/shared/coach/check-in";
import { canAutoShowDigestAfterOnboarding } from "@/features/digest/digest-eligibility";
import { getJson, postJson } from "@/lib/api/client";
import { toLocalDateString } from "@/lib/dates/day";
import { useOnboardingProgress } from "@/features/onboarding/onboarding-progress-provider";
import { usePageOnboardingReady } from "@/features/onboarding/onboarding-readiness";

const DIGEST_FAILURE_RETRY_COOLDOWN_MS = 15 * 60 * 1000;

/** Both check-in surfaces claim presentation once; opening owns generation. */
export function useCheckInOffer(enabled: boolean) {
  const account = useOnboardingProgress();
  const ready = usePageOnboardingReady();
  const completedAt = account?.progress?.completed_at;
  const [payload, setPayload] = useState<DigestPayload | null>(null);
  const settledClientDateRef = useRef<string | null>(null);
  const lastFailureAtRef = useRef(0);
  const dismiss = useCallback(() => setPayload(null), []);
  useEffect(() => {
    if (!enabled || !ready || !completedAt) return;
    let stopped = false;
    let loading = false;
    const read = async () => {
      if (loading || document.hidden) return;
      const clientToday = toLocalDateString();
      if (settledClientDateRef.current === clientToday) return;
      if (
        lastFailureAtRef.current > 0 &&
        Date.now() - lastFailureAtRef.current < DIGEST_FAILURE_RETRY_COOLDOWN_MS
      ) {
        return;
      }
      loading = true;
      try {
        const next = digestPayloadSchema.parse(await getJson("/api/digest"));
        if (stopped) return;
        lastFailureAtRef.current = 0;
        if (!next.shouldAutoShow || !canAutoShowDigestAfterOnboarding(completedAt, next.localDate)) {
          settledClientDateRef.current = clientToday;
          return;
        }
        const result = await postJson<{ claimed: boolean }>("/api/digest/ack", { referenceId: next.id, localDate: next.localDate });
        settledClientDateRef.current = clientToday;
        if (!stopped && result.claimed) setPayload(next);
      } catch {
        lastFailureAtRef.current = Date.now();
        /* Opening Check-in exposes actionable errors; the invitation is optional. */
      }
      finally { loading = false; }
    };
    void read();
    const checkRollover = () => {
      if (!document.hidden && settledClientDateRef.current !== toLocalDateString()) {
        void read();
      }
    };
    window.addEventListener("focus", checkRollover);
    window.addEventListener("online", checkRollover);
    // Pure local-date rollover check; avoids hammering /api/digest every 60s.
    const timer = window.setInterval(checkRollover, 60000);
    return () => { stopped = true; window.clearInterval(timer); window.removeEventListener("focus", checkRollover); window.removeEventListener("online", checkRollover); };
  }, [enabled, ready, completedAt]);
  return { payload, dismiss };
}
