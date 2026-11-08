"use client";

import type { Route } from "@/features/ux-mobile/kit/nav-context";
import { CheckInSheet } from "@/features/ux-mobile/kit/sheets/check-in-sheet";
import { CoachSheet } from "@/features/ux-mobile/kit/sheets/coach-sheet";
import { NewGoalSheet } from "@/features/ux-mobile/kit/sheets/new-goal-sheet";
import { ProfileSheet } from "@/features/ux-mobile/kit/sheets/profile-sheet";
import { RecoverySheet } from "@/features/ux-mobile/kit/sheets/recovery-sheet";
import { SessionSheet } from "@/features/ux-mobile/kit/sheets/session-sheet";

/** Sheets every concept shares; a concept can override any of them by name. */
export function SharedSheet({ route }: { route: Route }) {
  switch (route.name) {
    case "check-in":
      return <CheckInSheet />;
    case "coach":
      return <CoachSheet question={route.params.q} />;
    case "new-goal":
      return <NewGoalSheet />;
    case "profile":
      return <ProfileSheet />;
    case "recovery":
      return <RecoverySheet />;
    case "session":
      return <SessionSheet id={route.params.id} />;
    default:
      return null;
  }
}
