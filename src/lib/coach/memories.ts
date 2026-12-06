import { z } from "zod";
import { coachMemorySchema, coachTopicSchema, type CoachMemory } from "@cadence/shared/coach";
import { ApiRouteError } from "@/lib/api/route";
import { coachDatabaseError } from "@/lib/coach/api";
import type { createClient } from "@/lib/supabase/server";
import type { createAdminClient } from "@/lib/supabase/admin";

type UserClient = Awaited<ReturnType<typeof createClient>>;
type AdminClient = ReturnType<typeof createAdminClient>;

export async function requireOwnedCoachTopic({
  client,
  userId,
  topicId,
}: {
  client: UserClient | AdminClient;
  userId: string;
  topicId: string;
}) {
  const { data, error } = await client
    .from("coach_topics")
    .select("*")
    .eq("id", topicId)
    .eq("owner_id", userId)
    .maybeSingle();
  coachDatabaseError(error);
  if (!data) throw new ApiRouteError(404, "topic_not_found", "Topic not found.");
  return coachTopicSchema.parse(data);
}

export async function listCoachMemories({
  supabase,
  userId,
  topicId,
  kind,
  limit = 100,
}: {
  supabase: UserClient;
  userId: string;
  topicId?: string | null;
  kind?: "preference" | "observation";
  limit?: number;
}): Promise<CoachMemory[]> {
  let query = supabase.from("coach_memories").select("*").eq("owner_id", userId);
  if (topicId === null) query = query.is("topic_id", null);
  else if (topicId !== undefined) query = query.eq("topic_id", topicId);
  if (kind) query = query.eq("kind", kind);
  const result = await query
    .order("updated_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(limit);
  coachDatabaseError(result.error);
  return z.array(coachMemorySchema).parse(result.data ?? []);
}

export async function createCoachMemory({
  admin,
  userId,
  topicId,
  content,
  kind = "preference",
  sourceMessageId,
}: {
  admin: AdminClient;
  userId: string;
  topicId: string | null;
  content: string;
  kind?: "preference" | "observation";
  sourceMessageId?: string;
}): Promise<CoachMemory> {
  if (topicId) {
    await requireOwnedCoachTopic({ client: admin, userId, topicId });
  }
  if (sourceMessageId) {
    const source = await admin
      .from("coach_messages")
      .select("id,role,thread_id")
      .eq("id", sourceMessageId)
      .eq("owner_id", userId)
      .maybeSingle();
    coachDatabaseError(source.error);
    if (!source.data || source.data.role !== "user") {
      throw new ApiRouteError(404, "message_not_found", "The source message is unavailable.");
    }
    if (topicId) {
      const thread = await admin
        .from("coach_threads")
        .select("topic_id")
        .eq("id", source.data.thread_id)
        .eq("owner_id", userId)
        .single();
      coachDatabaseError(thread.error);
      if (thread.data?.topic_id !== topicId) {
        throw new ApiRouteError(400, "memory_scope_invalid", "Choose the source conversation's topic or global scope.");
      }
    }
  }
  const result = await admin
    .from("coach_memories")
    .insert({
      owner_id: userId,
      topic_id: topicId,
      content,
      kind,
      source_message_id: sourceMessageId ?? null,
    })
    .select("*")
    .single();
  coachDatabaseError(result.error);
  return coachMemorySchema.parse(result.data);
}

export async function updateCoachMemory({
  admin,
  userId,
  memoryId,
  version,
  content,
}: {
  admin: AdminClient;
  userId: string;
  memoryId: string;
  version: number;
  content: string;
}): Promise<CoachMemory> {
  const result = await admin
    .from("coach_memories")
    .update({
      content,
      version: version + 1,
      updated_at: new Date().toISOString(),
      source_message_id: null,
    })
    .eq("id", memoryId)
    .eq("owner_id", userId)
    .eq("version", version)
    .select("*")
    .maybeSingle();
  coachDatabaseError(result.error);
  if (!result.data) {
    throw new ApiRouteError(409, "memory_conflict", "This memory changed. Refresh and try again.");
  }
  return coachMemorySchema.parse(result.data);
}

export async function deleteCoachMemory({
  admin,
  userId,
  memoryId,
  version,
}: {
  admin: AdminClient;
  userId: string;
  memoryId: string;
  version: number;
}) {
  const result = await admin
    .from("coach_memories")
    .delete()
    .eq("id", memoryId)
    .eq("owner_id", userId)
    .eq("version", version)
    .select("id")
    .maybeSingle();
  coachDatabaseError(result.error);
  if (!result.data) {
    throw new ApiRouteError(409, "memory_conflict", "This memory changed. Refresh and try again.");
  }
  return { deleted: true as const, memoryId: result.data.id };
}
