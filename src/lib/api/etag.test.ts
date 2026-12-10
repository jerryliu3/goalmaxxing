// @vitest-environment node

import { describe, expect, it } from "vitest";
import {
  computeWeakEtag,
  matchIfNoneMatch,
  notModifiedResponse,
  readCoachRevisionToken,
} from "./etag";

describe("api etag helper", () => {
  it("computes deterministic weak ETags across inputs", () => {
    const first = computeWeakEtag(["planner", "u1", 7, "2026-12-10"]);
    const second = computeWeakEtag(["planner", "u1", 7, "2026-12-10"]);
    const third = computeWeakEtag(["planner", "u1", 8, "2026-12-10"]);

    expect(first).toMatch(/^W\/"[a-f0-9]{24}"$/);
    expect(first).toBe(second);
    expect(first).not.toBe(third);
  });

  it("matches weak, strong, comma-separated, and wildcard If-None-Match headers", () => {
    const etag = 'W/"0123456789abcdef01234567"';
    expect(
      matchIfNoneMatch(
        new Request("http://localhost/test", {
          headers: { "If-None-Match": etag },
        }),
        etag
      )
    ).toBe(true);
    expect(
      matchIfNoneMatch(
        new Request("http://localhost/test", {
          headers: { "If-None-Match": '"other", "0123456789abcdef01234567"' },
        }),
        etag
      )
    ).toBe(true);
    expect(
      matchIfNoneMatch(
        new Request("http://localhost/test", {
          headers: { "If-None-Match": "*" },
        }),
        etag
      )
    ).toBe(true);
    expect(
      matchIfNoneMatch(
        new Request("http://localhost/test", {
          headers: { "If-None-Match": 'W/"different"' },
        }),
        etag
      )
    ).toBe(false);
  });

  it("returns 304 Not Modified with ETag and Cache-Control", () => {
    const response = notModifiedResponse('W/"abc"');
    expect(response.status).toBe(304);
    expect(response.headers.get("etag")).toBe('W/"abc"');
    expect(response.headers.get("cache-control")).toBe("private, no-cache");
  });

  it("returns null cleanly when supabase client lacks .from()", async () => {
    await expect(readCoachRevisionToken({}, "u1")).resolves.toBeNull();
  });
});
