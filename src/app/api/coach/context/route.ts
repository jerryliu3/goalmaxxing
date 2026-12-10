import { NextResponse } from "next/server";
import { coachPageSchema } from "@cadence/shared/coach";
import { ApiRouteError, withRoute } from "@/lib/api/route";
import {
  computeWeakEtag,
  matchIfNoneMatch,
  notModifiedResponse,
} from "@/lib/api/etag";
import { requireCoachContext } from "@/lib/coach/api";
import { loadCoachContext, readCoachRevision } from "@/lib/coach/context";
import { getDateInTimezone } from "@/lib/dates/timezone";
import { loadDigestProfile } from "@/lib/digest/load";

export async function GET(request: Request) {
  return withRoute(async ({ correlationId }) => {
    const context = await requireCoachContext(request);
    const raw = new URL(request.url).searchParams.get("page") ?? '{"surface":"plan"}';
    if (raw.length > 3000) {
      throw new ApiRouteError(400, "validation_failed", "Page context is too large.");
    }
    let data: unknown;
    try {
      data = JSON.parse(raw);
    } catch {
      throw new ApiRouteError(400, "validation_failed", "Invalid page context.");
    }
    const page = coachPageSchema.safeParse(data);
    if (!page.success) {
      throw new ApiRouteError(400, "validation_failed", "Invalid page context.");
    }

    const canCheckEtag =
      typeof (context.admin as { from?: unknown })?.from === "function" &&
      typeof (context.supabase as { from?: unknown })?.from === "function";

    let etag: string | null = null;
    if (canCheckEtag) {
      try {
        const [revision, profile] = await Promise.all([
          readCoachRevision(context),
          loadDigestProfile(context.supabase, context.userId),
        ]);
        const today = getDateInTimezone(new Date(), profile.timezone);
        etag = computeWeakEtag([
          "coach-context",
          context.userId,
          revision,
          today,
          JSON.stringify(page.data),
        ]);
        if (matchIfNoneMatch(request, etag)) {
          return notModifiedResponse(etag);
        }
      } catch {
        etag = null;
      }
    }

    const coachContext = await loadCoachContext(context, page.data);
    return NextResponse.json(
      {
        context: coachContext,
        correlationId,
      },
      {
        headers: {
          "Cache-Control": etag ? "private, no-cache" : "private, no-store",
          ...(etag ? { ETag: etag } : {}),
        },
      }
    );
  });
}
