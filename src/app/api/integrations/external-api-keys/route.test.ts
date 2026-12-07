import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  userId: "11111111-1111-4111-8111-111111111111",
  keyId: "22222222-2222-4222-8222-222222222222",
  requireAuth: vi.fn(),
  requireEnabled: vi.fn(),
  listKeys: vi.fn(),
  createKey: vi.fn(),
  revokeKey: vi.fn(),
}));

vi.mock("@/lib/api/route", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/route")>();
  return {
    ...actual,
    requireAuthenticatedRequestContext: mocks.requireAuth,
  };
});
vi.mock("@/lib/external-tools/auth", () => ({
  requireExternalToolsEnabled: mocks.requireEnabled,
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({}),
}));
vi.mock("@/lib/external-tools/api-keys", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/external-tools/api-keys")>();
  return {
    ...actual,
    listExternalApiKeys: mocks.listKeys,
    createExternalApiKey: mocks.createKey,
    revokeExternalApiKey: mocks.revokeKey,
  };
});

import { GET, POST } from "./route";
import { DELETE } from "./[id]/route";

describe("personal API key management routes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireAuth.mockResolvedValue({ userId: mocks.userId });
  });

  it("lists, creates, and revokes personal API keys for authenticated sessions", async () => {
    mocks.listKeys.mockResolvedValueOnce([]);
    const listResponse = await GET(new Request("https://goalmaxxing.xyz/api/integrations/external-api-keys"));
    expect(listResponse.status).toBe(200);
    expect(await listResponse.json()).toMatchObject({ keys: [] });

    mocks.createKey.mockResolvedValueOnce({
      key: {
        id: mocks.keyId,
        name: "Instinct",
        keyPrefix: "gmx_pat_sample",
        createdAt: "2026-10-14T00:00:00Z",
        lastUsedAt: null,
        expiresAt: null,
      },
      token: `gmx_pat_${"a".repeat(32)}`,
    });
    const createResponse = await POST(
      new Request("https://goalmaxxing.xyz/api/integrations/external-api-keys", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: "Instinct", expiresInDays: 90 }),
      })
    );
    expect(createResponse.status).toBe(201);
    expect(mocks.createKey).toHaveBeenCalledWith(
      expect.objectContaining({ userId: mocks.userId, name: "Instinct", expiresInDays: 90 })
    );

    mocks.revokeKey.mockResolvedValueOnce({ revoked: true, keyId: mocks.keyId });
    const deleteResponse = await DELETE(
      new Request(`https://goalmaxxing.xyz/api/integrations/external-api-keys/${mocks.keyId}`, {
        method: "DELETE",
      }),
      { params: Promise.resolve({ id: mocks.keyId }) }
    );
    expect(deleteResponse.status).toBe(200);
    expect(await deleteResponse.json()).toMatchObject({ revoked: true, keyId: mocks.keyId });
  });

  it("rejects malformed UUIDs on delete", async () => {
    const response = await DELETE(
      new Request("https://goalmaxxing.xyz/api/integrations/external-api-keys/not-a-uuid", {
        method: "DELETE",
      }),
      { params: Promise.resolve({ id: "not-a-uuid" }) }
    );
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ code: "validation_failed" });
  });
});
