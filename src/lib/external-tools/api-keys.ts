import { createHash, randomBytes } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { ApiRouteError } from "@/lib/api/route";
import type { createAdminClient } from "@/lib/supabase/admin";
import { getSupabaseConfig } from "@/lib/supabase/config";
import type { Database } from "@/lib/supabase/database.types";

type AdminClient = ReturnType<typeof createAdminClient>;

export const PERSONAL_API_KEY_PREFIX = "gmx_pat_";
export const MAX_ACTIVE_EXTERNAL_API_KEYS = 10;

const PERSONAL_API_KEY_PATTERN = /^gmx_pat_[A-Za-z0-9_-]{32,128}$/;
const SESSION_CACHE_MAX_TTL_MS = 10 * 60_000;
const SESSION_CACHE_EXPIRY_BUFFER_MS = 60_000;
const LAST_USED_TOUCH_INTERVAL_MS = 60_000;

export const createExternalApiKeySchema = z
  .object({
    name: z.string().trim().min(1, "Enter a name for this API key.").max(80),
    expiresInDays: z.number().int().min(1).max(365).nullable().optional(),
  })
  .strict();

export const externalApiKeySummarySchema = z.object({
  id: z.uuid(),
  name: z.string(),
  keyPrefix: z.string(),
  createdAt: z.string(),
  lastUsedAt: z.string().nullable(),
  expiresAt: z.string().nullable(),
});

export type ExternalApiKeySummary = z.infer<typeof externalApiKeySummarySchema>;

interface CachedKeySession {
  userId: string;
  accessToken: string;
  expiresAtMs: number;
}

const sessionCache = new Map<string, CachedKeySession>();

export function resetPersonalApiKeyCacheForTests() {
  sessionCache.clear();
}

export function isPersonalApiKey(token: string) {
  return token.startsWith(PERSONAL_API_KEY_PREFIX);
}

export function hashPersonalApiKey(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

function toSummary(row: {
  id: string;
  name: string;
  key_prefix: string;
  created_at: string;
  last_used_at: string | null;
  expires_at: string | null;
}): ExternalApiKeySummary {
  return externalApiKeySummarySchema.parse({
    id: row.id,
    name: row.name,
    keyPrefix: row.key_prefix,
    createdAt: row.created_at,
    lastUsedAt: row.last_used_at,
    expiresAt: row.expires_at,
  });
}

function jwtExpiresAtMs(accessToken: string) {
  try {
    const payloadSegment = accessToken.split(".")[1];
    if (!payloadSegment) return Date.now() + 5 * 60_000;
    const payload = JSON.parse(Buffer.from(payloadSegment, "base64url").toString("utf8")) as {
      exp?: unknown;
    };
    if (typeof payload.exp === "number" && Number.isFinite(payload.exp)) {
      return payload.exp * 1000;
    }
  } catch {
    // Fallback to conservative 5-minute TTL if JWT payload cannot be decoded.
  }
  return Date.now() + 5 * 60_000;
}

export function createStatelessAnonClient() {
  const { supabaseUrl, supabaseAnonKey } = getSupabaseConfig();
  return createClient<Database>(supabaseUrl, supabaseAnonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}

export function createBearerSupabaseClient(accessToken: string) {
  const { supabaseUrl, supabaseAnonKey } = getSupabaseConfig();
  return createClient<Database>(supabaseUrl, supabaseAnonKey, {
    global: {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}

export async function listExternalApiKeys({
  admin,
  userId,
}: {
  admin: AdminClient;
  userId: string;
}): Promise<ExternalApiKeySummary[]> {
  const { data, error } = await admin
    .from("external_api_keys")
    .select("id,name,key_prefix,created_at,last_used_at,expires_at")
    .eq("owner_id", userId)
    .is("revoked_at", null)
    .order("created_at", { ascending: false });

  if (error) {
    throw new ApiRouteError(503, "api_keys_load_failed", "Personal API keys could not be loaded.", undefined, error);
  }

  return (data ?? []).map(toSummary);
}

export async function createExternalApiKey({
  admin,
  userId,
  name,
  expiresInDays = null,
}: {
  admin: AdminClient;
  userId: string;
  name: string;
  expiresInDays?: number | null;
}): Promise<{ key: ExternalApiKeySummary; token: string }> {
  const activeCountResult = await admin
    .from("external_api_keys")
    .select("id", { count: "exact", head: true })
    .eq("owner_id", userId)
    .is("revoked_at", null);

  if (activeCountResult.error) {
    throw new ApiRouteError(
      503,
      "api_key_create_failed",
      "Personal API key could not be created.",
      undefined,
      activeCountResult.error
    );
  }

  if ((activeCountResult.count ?? 0) >= MAX_ACTIVE_EXTERNAL_API_KEYS) {
    throw new ApiRouteError(
      409,
      "api_key_limit_reached",
      `You can keep at most ${MAX_ACTIVE_EXTERNAL_API_KEYS} active personal API keys. Revoke an unused key first.`
    );
  }

  const secret = randomBytes(24).toString("base64url");
  const plaintextToken = `${PERSONAL_API_KEY_PREFIX}${secret}`;
  const keyPrefix = plaintextToken.slice(0, 14);
  const tokenHash = hashPersonalApiKey(plaintextToken);
  const expiresAt =
    typeof expiresInDays === "number"
      ? new Date(Date.now() + expiresInDays * 86_400_000).toISOString()
      : null;

  const { data, error } = await admin
    .from("external_api_keys")
    .insert({
      owner_id: userId,
      name,
      key_prefix: keyPrefix,
      token_hash: tokenHash,
      expires_at: expiresAt,
    })
    .select("id,name,key_prefix,created_at,last_used_at,expires_at")
    .single();

  if (error || !data) {
    throw new ApiRouteError(503, "api_key_create_failed", "Personal API key could not be created.", undefined, error);
  }

  return {
    key: toSummary(data),
    token: plaintextToken,
  };
}

export async function revokeExternalApiKey({
  admin,
  userId,
  keyId,
}: {
  admin: AdminClient;
  userId: string;
  keyId: string;
}): Promise<{ revoked: true; keyId: string }> {
  const { data, error } = await admin
    .from("external_api_keys")
    .update({ revoked_at: new Date().toISOString() })
    .eq("id", keyId)
    .eq("owner_id", userId)
    .is("revoked_at", null)
    .select("id")
    .maybeSingle();

  if (error) {
    throw new ApiRouteError(503, "api_key_revoke_failed", "Personal API key could not be revoked.", undefined, error);
  }
  if (!data) {
    throw new ApiRouteError(404, "api_key_not_found", "The personal API key was not found or is already revoked.");
  }

  sessionCache.delete(keyId);
  return { revoked: true, keyId: data.id };
}

async function mintUserAccessToken({
  admin,
  userId,
  createAnonClient = createStatelessAnonClient,
}: {
  admin: AdminClient;
  userId: string;
  createAnonClient?: typeof createStatelessAnonClient;
}): Promise<string> {
  const { data: userData, error: userError } = await admin.auth.admin.getUserById(userId);
  const email = userData?.user?.email;
  if (userError || !email) {
    throw new ApiRouteError(
      401,
      "invalid_token",
      "This API key's account is unavailable. Sign in and issue a new key.",
      undefined,
      userError
    );
  }

  const { data: linkData, error: linkError } = await admin.auth.admin.generateLink({
    type: "magiclink",
    email,
  });
  const hashedToken = linkData?.properties?.hashed_token;
  if (linkError || !hashedToken) {
    throw new ApiRouteError(
      503,
      "api_key_auth_failed",
      "Account session could not be established for this API key.",
      undefined,
      linkError
    );
  }

  const anonClient = createAnonClient();
  const { data: otpData, error: otpError } = await anonClient.auth.verifyOtp({
    token_hash: hashedToken,
    type: "magiclink",
  });
  const accessToken = otpData?.session?.access_token;
  if (otpError || !accessToken) {
    throw new ApiRouteError(
      503,
      "api_key_auth_failed",
      "Account session could not be verified for this API key.",
      undefined,
      otpError
    );
  }

  return accessToken;
}

export async function resolvePersonalApiKeySession({
  admin,
  token,
  createAnonClient = createStatelessAnonClient,
}: {
  admin: AdminClient;
  token: string;
  createAnonClient?: typeof createStatelessAnonClient;
}): Promise<{ userId: string; keyId: string; accessToken: string }> {
  if (!PERSONAL_API_KEY_PATTERN.test(token)) {
    throw new ApiRouteError(401, "invalid_token", "The personal API key format is invalid.");
  }

  const tokenHash = hashPersonalApiKey(token);
  const { data, error } = await admin
    .from("external_api_keys")
    .select("id,owner_id,revoked_at,expires_at,last_used_at")
    .eq("token_hash", tokenHash)
    .maybeSingle();

  if (error) {
    throw new ApiRouteError(503, "connection_lookup_failed", "Personal API key could not be verified.", undefined, error);
  }
  if (!data || data.revoked_at) {
    throw new ApiRouteError(401, "invalid_token", "This personal API key is invalid or revoked.");
  }
  if (data.expires_at && Date.parse(data.expires_at) <= Date.now()) {
    sessionCache.delete(data.id);
    throw new ApiRouteError(401, "invalid_token", "This personal API key has expired. Create a new key in Settings.");
  }

  const now = Date.now();
  const lastUsedMs = data.last_used_at ? Date.parse(data.last_used_at) : 0;
  if (!lastUsedMs || now - lastUsedMs > LAST_USED_TOUCH_INTERVAL_MS) {
    try {
      await admin
        .from("external_api_keys")
        .update({ last_used_at: new Date(now).toISOString() })
        .eq("id", data.id);
    } catch {
      // Non-fatal metadata update.
    }
  }

  const cached = sessionCache.get(data.id);
  if (cached && cached.userId === data.owner_id && cached.expiresAtMs - now > SESSION_CACHE_EXPIRY_BUFFER_MS) {
    return {
      userId: data.owner_id,
      keyId: data.id,
      accessToken: cached.accessToken,
    };
  }

  const accessToken = await mintUserAccessToken({
    admin,
    userId: data.owner_id,
    createAnonClient,
  });
  const expiresAtMs = Math.min(jwtExpiresAtMs(accessToken), now + SESSION_CACHE_MAX_TTL_MS);
  sessionCache.set(data.id, {
    userId: data.owner_id,
    accessToken,
    expiresAtMs,
  });

  return {
    userId: data.owner_id,
    keyId: data.id,
    accessToken,
  };
}
