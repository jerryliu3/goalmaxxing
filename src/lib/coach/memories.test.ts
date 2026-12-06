import { describe, expect, it, vi } from "vitest";
import { createCoachMemory, deleteCoachMemory, listCoachMemories, updateCoachMemory } from "./memories";

const userId = "11111111-1111-4111-8111-111111111111";
const topicId = "22222222-2222-4222-8222-222222222222";
const memoryId = "33333333-3333-4333-8333-333333333333";

const memoryRow = {
  id: memoryId,
  owner_id: userId,
  topic_id: null,
  content: "Keep Thursdays light for recovery",
  kind: "preference" as const,
  source_message_id: null,
  version: 0,
  created_at: "2026-10-01T00:00:00Z",
  updated_at: "2026-10-01T00:00:00Z",
};

describe("coach memories service", () => {
  it("lists owned coach memories filtered by topic or kind", async () => {
    const chain = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      is: vi.fn().mockReturnThis(),
      order: vi.fn().mockReturnThis(),
      limit: vi.fn().mockResolvedValue({ data: [memoryRow], error: null }),
    };
    const supabase = { from: () => chain } as unknown as Parameters<typeof listCoachMemories>[0]["supabase"];
    const rows = await listCoachMemories({ supabase, userId, topicId: null, kind: "preference", limit: 25 });
    expect(rows).toEqual([memoryRow]);
    expect(chain.eq).toHaveBeenCalledWith("owner_id", userId);
    expect(chain.is).toHaveBeenCalledWith("topic_id", null);
    expect(chain.eq).toHaveBeenCalledWith("kind", "preference");
    expect(chain.limit).toHaveBeenCalledWith(25);
  });

  it("rejects creating a memory on an unowned topic", async () => {
    const admin = {
      from: () => ({
        select: () => ({
          eq: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: null, error: null }),
            }),
          }),
        }),
      }),
    } as unknown as Parameters<typeof createCoachMemory>[0]["admin"];

    await expect(
      createCoachMemory({ admin, userId, topicId, content: "Test", kind: "preference" })
    ).rejects.toMatchObject({ status: 404, code: "topic_not_found" });
  });

  it("enforces optimistic version locking on memory updates and deletes", async () => {
    const emptyResult = {
      eq: vi.fn().mockReturnThis(),
      select: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
    };
    const admin = {
      from: () => ({
        update: () => emptyResult,
        delete: () => emptyResult,
      }),
    } as unknown as Parameters<typeof updateCoachMemory>[0]["admin"];

    await expect(
      updateCoachMemory({ admin, userId, memoryId, version: 1, content: "Updated" })
    ).rejects.toMatchObject({ status: 409, code: "memory_conflict" });

    await expect(
      deleteCoachMemory({ admin, userId, memoryId, version: 1 })
    ).rejects.toMatchObject({ status: 409, code: "memory_conflict" });
  });
});
