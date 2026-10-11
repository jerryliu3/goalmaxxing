"use client";

import { toast } from "sonner";

const NOTICE_ID = "planner-feedback";
const NOTICE_DURATION_MS = 4000;
let expiry: ReturnType<typeof setTimeout> | undefined;

function dismiss() {
  clearTimeout(expiry);
  expiry = undefined;
  toast.dismiss(NOTICE_ID);
}

function show(kind: "error" | "success" | "warning", message: string) {
  clearTimeout(expiry);
  // Own the lifetime so hover/focus and hidden pages cannot retain stale planner notices.
  toast[kind](message, { id: NOTICE_ID, duration: Infinity, closeButton: true });
  expiry = setTimeout(dismiss, NOTICE_DURATION_MS);
}

/** One replaceable, short-lived notice for planning actions across every view. */
export const plannerNotice = {
  error: (message: string) => show("error", message),
  success: (message: string) => show("success", message),
  warning: (message: string) => show("warning", message),
  dismiss,
};
