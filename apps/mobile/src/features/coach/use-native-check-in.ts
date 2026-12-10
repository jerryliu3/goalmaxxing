import { format } from "date-fns";
import { useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { digestPayloadSchema, type DigestPayload } from "@cadence/shared/coach/check-in";
import { useCoachCheckIn } from "@cadence/shared/coach/use-check-in";
import { api } from "../../lib/api";

const DIGEST_FAILURE_RETRY_COOLDOWN_MS = 15 * 60 * 1000;

function todayLocalDate() {
  return format(new Date(), "yyyy-MM-dd");
}

export function useNativeCheckIn(enabled: boolean) {
  const [offered, setOffered] = useState<DigestPayload | null>(null);
  const briefing = useCoachCheckIn(api);
  const settledClientDateRef = useRef<string | null>(null);
  const lastFailureAtRef = useRef(0);
  useEffect(() => {
    if (!enabled) return;
    let disposed = false;
    let loading = false;
    const load = async () => {
      if (loading || AppState.currentState !== "active") return;
      const clientToday = todayLocalDate();
      if (settledClientDateRef.current === clientToday) return;
      if (
        lastFailureAtRef.current > 0 &&
        Date.now() - lastFailureAtRef.current < DIGEST_FAILURE_RETRY_COOLDOWN_MS
      ) {
        return;
      }
      loading = true;
      try {
        const next = digestPayloadSchema.parse(await api.getJson("/api/digest"));
        if (disposed) return;
        lastFailureAtRef.current = 0;
        if (!next.shouldAutoShow) {
          settledClientDateRef.current = clientToday;
          return;
        }
        const result = await api.postJson<{ claimed: boolean }>("/api/digest/ack", { referenceId: next.id, localDate: next.localDate });
        settledClientDateRef.current = clientToday;
        if (!disposed && result.claimed) setOffered(next);
      } catch {
        lastFailureAtRef.current = Date.now();
        /* A failed offer can retry on the next foreground open after cooldown. */
      }
      finally { loading = false; }
    };
    void load();
    const checkRollover = () => {
      if (AppState.currentState === "active" && settledClientDateRef.current !== todayLocalDate()) {
        void load();
      }
    };
    const timer = setInterval(checkRollover, 60000);
    const subscription = AppState.addEventListener("change", state => { if (state === "active") checkRollover(); });
    return () => { disposed = true; clearInterval(timer); subscription.remove(); };
  }, [enabled]);
  return {
    ...briefing, enabled, offered, skip: () => setOffered(null),
    open: async () => { const next = offered; setOffered(null); await briefing.open(next ?? undefined); },
  };
}
