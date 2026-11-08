import { triggerLightPressFeedback } from "@/lib/feedback/haptics";

/**
 * The study's haptic vocabulary on top of the one web vibration call. On iOS
 * these map to selection, light impact, success, and warning feedback.
 */
const DURATION_MS = { selection: 4, impact: 8, success: 14, warning: 20 } as const;

export type HapticKind = keyof typeof DURATION_MS;

export function haptic(kind: HapticKind) {
  triggerLightPressFeedback(DURATION_MS[kind]);
}
