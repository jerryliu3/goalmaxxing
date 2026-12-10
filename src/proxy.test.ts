import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";
import { proxy, shouldBypassSessionRefresh } from "./proxy";

const updateSessionMock = vi.fn(async (request: NextRequest) => {
  void request;
  return NextResponse.next();
});

vi.mock("@/lib/supabase/proxy", () => ({
  updateSession: (request: NextRequest) => updateSessionMock(request),
}));

describe("proxy", () => {
  beforeEach(() => {
    updateSessionMock.mockClear();
  });

  it("skips session refresh on public and static marketing routes", async () => {
    for (const path of ["/", "/privacy", "/terms", "/developers", "/demo", "/demo/calendar", "/user/alex"]) {
      const request = new NextRequest(`http://localhost:3000${path}`);
      const response = await proxy(request);

      expect(shouldBypassSessionRefresh(path)).toBe(true);
      expect(response.status).toBe(200);
    }

    expect(updateSessionMock).not.toHaveBeenCalled();
  });

  it("redirects legacy root query links before session refresh", async () => {
    const dayRequest = new NextRequest("http://localhost:3000/?day=2026-08-04");
    const dayResponse = await proxy(dayRequest);
    expect(dayResponse.status).toBe(307);
    expect(dayResponse.headers.get("location")).toBe(
      "http://localhost:3000/calendar?view=day&day=2026-08-04&month=2026-08"
    );

    const tabRequest = new NextRequest("http://localhost:3000/?tab=past");
    const tabResponse = await proxy(tabRequest);
    expect(tabResponse.status).toBe(307);
    expect(tabResponse.headers.get("location")).toBe("http://localhost:3000/calendar?view=day");

    const viewRequest = new NextRequest("http://localhost:3000/?view=month&month=2026-09");
    const viewResponse = await proxy(viewRequest);
    expect(viewResponse.status).toBe(307);
    expect(viewResponse.headers.get("location")).toBe(
      "http://localhost:3000/calendar?view=month&month=2026-09"
    );

    expect(updateSessionMock).not.toHaveBeenCalled();
  });

  it("passes authenticated app and auth routes through session update", async () => {
    for (const path of ["/calendar", "/login", "/admin", "/ux/brand"]) {
      updateSessionMock.mockClear();
      const request = new NextRequest(`http://localhost:3000${path}`);
      await proxy(request);
      expect(updateSessionMock).toHaveBeenCalledTimes(1);
      expect(updateSessionMock).toHaveBeenCalledWith(request);
    }
  });
});
