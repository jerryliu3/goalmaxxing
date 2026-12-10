import { NextResponse, type NextRequest } from "next/server";
import {
  isValidCalendarViewMode,
  isValidDate,
  isValidMonth,
} from "@cadence/shared/planner/calendar-state";
import { updateSession } from "@/lib/supabase/proxy";

const PUBLIC_STATIC_PREFIXES = [
  "/privacy",
  "/terms",
  "/developers",
  "/demo",
  "/user",
] as const;

export function shouldBypassSessionRefresh(pathname: string): boolean {
  if (pathname === "/") {
    return true;
  }
  return PUBLIC_STATIC_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}

export function resolveLegacyRootRedirect(request: NextRequest): string | null {
  if (request.nextUrl.pathname !== "/") {
    return null;
  }
  const params = request.nextUrl.searchParams;
  const day = params.get("day");
  if (isValidDate(day)) {
    const nextParams = new URLSearchParams();
    nextParams.set("view", "day");
    nextParams.set("day", day);
    nextParams.set("month", day.slice(0, 7));
    return `/calendar?${nextParams.toString()}`;
  }

  const tab = params.get("tab");
  if (tab === "today" || tab === "not-today" || tab === "past") {
    return "/calendar?view=day";
  }

  const view = params.get("view");
  const month = params.get("month");
  const nextParams = new URLSearchParams();
  if (isValidCalendarViewMode(view)) {
    nextParams.set("view", view);
  }
  if (isValidMonth(month)) {
    nextParams.set("month", month);
  }
  const query = nextParams.toString();
  return query.length > 0 ? `/calendar?${query}` : null;
}

export async function proxy(request: NextRequest) {
  const legacyDestination = resolveLegacyRootRedirect(request);
  if (legacyDestination) {
    return NextResponse.redirect(new URL(legacyDestination, request.url));
  }

  if (shouldBypassSessionRefresh(request.nextUrl.pathname)) {
    return NextResponse.next({ request });
  }

  return updateSession(request);
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|robots.txt|sitemap.xml|manifest.webmanifest|sw.js|sentry-tunnel|brand-icon|api/|journey/|\\.well-known/|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|woff2|woff|ttf|otf|css|js|json|txt|xml|mp4|webm|riv|glb|bin|uint8)$).*)",
  ],
};
