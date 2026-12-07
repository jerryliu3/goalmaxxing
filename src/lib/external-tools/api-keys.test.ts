import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  createExternalApiKey,
  hashPersonalApiKey,
  isPersonalApiKey,
  listExternalApiKeys,
  MAX_ACTIVE_EXTERNAL_API_KEYS,
  resetPersonalApiKeyCacheForTests,
  resolvePersonalApiKeySession,
  revokeExternalApiKey,
} from "./api-keys";

vi.mock("@/lib/supabase/config", () => ({
  getSupabaseConfig: () => ({
    supabaseUrl: "https://project.supabase.co",
    supabaseAnonKey: "anon-key",
  }),
}));

const userId = "11111111-1111-4111-8111-111111111111";
const keyId = "22222222-2222-4222-8222-222222222222";

function makeJwt(expSeconds: number) {
  const payload = Buffer.from(JSON.stringify({ sub: userId, exp: expSeconds })).toString("base64url");
  return `header.${payload}.signature`;
}

describe("personal API keys", () => {
  beforeEach(() => {
    resetPersonalApiKeyCacheForTests();
    vi.clearAllMocks();
  });

  it("hashes plaintext keys with sha256 and enforces active key limits on create", async () => {
    const insertSingle = vi.fn().mockResolvedValue({
      data: {
        id: keyId,
        name: "Instinct",
        key_prefix: "gmx_pat_sample",
        created_at: "2026-10-14T00:00:00Z",
        last_used_at: null,
        expires_at: null,
      },
      error: null,
    });
    const admin = {
      from: () => ({
        select: () => ({
          eq: () => ({
            is: async () => ({ count: 0, error: null }),
          }),
        }),
        insert: vi.fn((payload: { token_hash: string; key_prefix: string }) => ({
          select: () => ({
            single: async () => {
              expect(payload.token_hash).toMatch(/^[a-f0-9]{64}$/);
              return insertSingle();
            },
          }),
        })),
      }),
    } as unknown as Parameters<typeof createExternalApiKey>[0]["admin"];

    const created = await createExternalApiKey({ admin, userId, name: "Instinct", expiresInDays: 90 });
    expect(isPersonalApiKey(created.token)).toBe(true);
    expect(hashPersonalApiKey(created.token)).toHaveLength(64);
    expect(created.key.name).toBe("Instinct");

    const fullAdmin = {
      from: () => ({
        select: () => ({
          eq: () => ({
            is: async () => ({ count: MAX_ACTIVE_EXTERNAL_API_KEYS, error: null }),
          }),
        }),
      }),
    } as unknown as Parameters<typeof createExternalApiKey>[0]["admin"];

    await expect(
      createExternalApiKey({ admin: fullAdmin, userId, name: "Too many" })
    ).rejects.toMatchObject({ status: 409, code: "api_key_limit_reached" });
  });

  it("lists active keys without exposing hashes and revokes owned keys", async () => {
    const admin = {
      from: () => ({
        select: () => ({
          eq: () => ({
            is: () => ({
              order: async () => ({
                data: [
                  {
                    id: keyId,
                    name: "Instinct",
                    key_prefix: "gmx_pat_abcd12",
                    created_at: "2026-10-14T00:00:00Z",
                    last_used_at: null,
                    expires_at: null,
                  },
                ],
                error: null,
              }),
            }),
          }),
        }),
        update: () => ({
          eq: () => ({
            eq: () => ({
              is: () => ({
                select: () => ({
                  maybeSingle: async () => ({ data: { id: keyId }, error: null }),
                }),
              }),
            }),
          }),
        }),
      }),
    } as unknown as Parameters<typeof listExternalApiKeys>[0]["admin"];

    const keys = await listExternalApiKeys({ admin, userId });
    expect(keys).toEqual([
      {
        id: keyId,
        name: "Instinct",
        keyPrefix: "gmx_pat_abcd12",
        createdAt: "2026-10-14T00:00:00Z",
        lastUsedAt: null,
        expiresAt: null,
      },
    ]);
    await expect(revokeExternalApiKey({ admin, userId, keyId })).resolves.toEqual({ revoked: true, keyId });
  });

  it("resolves valid API keys into cached user sessions and stops immediately once revoked", async () => {
    const plaintext = `gmx_pat_${"a".repeat(32)}`;
    const accessToken = makeJwt(Math.floor(Date.now() / 1000) + 3600);
    let revokedAt: string | null = null;
    const generateLink = vi.fn().mockResolvedValue({
      data: { properties: { hashed_token: "hashed-otp" } },
      error: null,
    });
    const verifyOtp = vi.fn().mockResolvedValue({
      data: { session: { access_token: accessToken } },
      error: null,
    });
    const admin = {
      from: () => ({
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({
              data: {
                id: keyId,
                owner_id: userId,
                revoked_at: revokedAt,
                expires_at: null,
                last_used_at: new Date().toISOString(),
              },
              error: null,
            }),
          }),
        }),
        update: () => ({ eq: async () => ({ error: null }) }),
      }),
      auth: {
        admin: {
          getUserById: async () => ({ data: { user: { email: "owner@example.com" } }, error: null }),
          generateLink,
        },
      },
    } as unknown as Parameters<typeof resolvePersonalApiKeySession>[0]["admin"];

    const createAnonClient = () => ({ auth: { verifyOtp } }) as unknown as ReturnType<
      typeof import("./api-keys").createStatelessAnonClient
    >;

    const first = await resolvePersonalApiKeySession({ admin, token: plaintext, createAnonClient });
    const second = await resolvePersonalApiKeySession({ admin, token: plaintext, createAnonClient });
    expect(first).toEqual({ userId, keyId, accessToken });
    expect(second).toEqual({ userId, keyId, accessToken });
    expect(generateLink).toHaveBeenCalledTimes(1);

    revokedAt = new Date().toISOString();
    await expect(
      resolvePersonalApiKeySession({ admin, token: plaintext, createAnonClient })
    ).rejects.toMatchObject({ status: 401, code: "invalid_token" });
  });
});
