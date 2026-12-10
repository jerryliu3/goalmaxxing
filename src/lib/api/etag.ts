import { createHash } from "node:crypto";
import { NextResponse } from "next/server";

type RevisionQueryClient = {
  from?: (table: string) => {
    select: (columns: string) => {
      eq: (column: string, value: string) => {
        maybeSingle: () => PromiseLike<{
          data: { revision?: number | null } | null;
          error: unknown;
        }>;
      };
    };
  };
};

export function computeWeakEtag(
  parts: ReadonlyArray<string | number | boolean | null | undefined>
): string {
  const hash = createHash("sha256");
  for (const part of parts) {
    hash.update(String(part ?? ""));
    hash.update("\u0000");
  }
  return `W/"${hash.digest("hex").slice(0, 24)}"`;
}

function normalizeEtagValue(value: string): string {
  const trimmed = value.trim();
  return trimmed.startsWith("W/") ? trimmed.slice(2).trim() : trimmed;
}

export function matchIfNoneMatch(request: Request, etag: string): boolean {
  const header = request.headers.get("if-none-match");
  if (!header) {
    return false;
  }
  const target = normalizeEtagValue(etag);
  return header
    .split(",")
    .map((candidate) => candidate.trim())
    .some(
      (candidate) =>
        candidate === "*" || normalizeEtagValue(candidate) === target
    );
}

export function notModifiedResponse(
  etag: string,
  cacheControl = "private, no-cache"
) {
  return new NextResponse(null, {
    status: 304,
    headers: {
      ETag: etag,
      "Cache-Control": cacheControl,
    },
  });
}

export async function readCoachRevisionToken(
  supabase: unknown,
  ownerId: string
): Promise<number | null> {
  const client = supabase as RevisionQueryClient | null | undefined;
  if (!client || typeof client.from !== "function") {
    return null;
  }
  try {
    const result = await client
      .from("coach_context_versions")
      .select("revision")
      .eq("owner_id", ownerId)
      .maybeSingle();
    if (result.error) {
      return null;
    }
    return typeof result.data?.revision === "number" ? result.data.revision : 0;
  } catch {
    return null;
  }
}
