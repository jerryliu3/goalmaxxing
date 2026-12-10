"use client";
import { useEffect, useRef } from "react";
import { useCoachConversations as useSharedConversations } from "@cadence/shared/coach/use-conversations";
import { getJson, postJson, requestJson } from "@/lib/api/client";
import { sendCoachTurn } from "@cadence/shared/coach/transport";

const COACH_RELOAD_COOLDOWN_MS = 5 * 60 * 1000;

const client = { getJson, postJson, requestJson, sendTurn: sendCoachTurn, createId: () => crypto.randomUUID() };
export function useCoachConversations(visible = true) {
  const controller = useSharedConversations(client, visible);
  const { reload, setError } = controller;
  const lastReloadAtRef = useRef(0);
  useEffect(() => {
    if (!visible) return;
    lastReloadAtRef.current = Date.now();
    const refresh = () => {
      if (document.hidden) return;
      const now = Date.now();
      if (now - lastReloadAtRef.current < COACH_RELOAD_COOLDOWN_MS) return;
      lastReloadAtRef.current = now;
      void reload().catch(error => setError(error.message));
    };
    window.addEventListener("online", refresh);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => { window.removeEventListener("online", refresh); window.removeEventListener("focus", refresh); document.removeEventListener("visibilitychange", refresh); };
  }, [reload, setError, visible]);
  return controller;
}
