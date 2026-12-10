import { beforeEach, describe, expect, it, vi } from "vitest";
import { clearApiClientEtagCache, createApiClient } from "./client";

describe("api-client ETag / 304 support", () => {
  beforeEach(() => {
    clearApiClientEtagCache();
  });

  it("sends If-None-Match and returns cached payload on 304 Not Modified", async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ ok: true, count: 42 }), {
          status: 200,
          headers: {
            "Content-Type": "application/json",
            ETag: 'W/"abc123"',
          },
        })
      )
      .mockResolvedValueOnce(
        new Response(null, {
          status: 304,
          headers: { ETag: 'W/"abc123"' },
        })
      );

    const client = createApiClient({ fetcher });

    const first = await client.getJson<{ ok: boolean; count: number }>("/api/test");
    expect(first).toEqual({ ok: true, count: 42 });

    const second = await client.getJson<{ ok: boolean; count: number }>("/api/test");
    expect(second).toEqual({ ok: true, count: 42 });

    const secondHeaders = new Headers(fetcher.mock.calls[1]?.[1]?.headers);
    expect(secondHeaders.get("If-None-Match")).toBe('W/"abc123"');
  });
});
