import { coachMemoryInputSchema } from "@cadence/shared/coach";
import { parseJsonBody } from "@/lib/api/route";
import { withCoachRoute } from "@/lib/coach/api";
import { createCoachMemory, listCoachMemories } from "@/lib/coach/memories";

export async function GET(request: Request) {
  return withCoachRoute(request, async (context) => {
    const memories = await listCoachMemories({
      supabase: context.supabase,
      userId: context.userId,
      limit: 500,
    });
    return { memories };
  });
}

export async function POST(request: Request) {
  return withCoachRoute(request, async (context) => {
    const body = await parseJsonBody({ request, schema: coachMemoryInputSchema });
    const memory = await createCoachMemory({
      admin: context.admin,
      userId: context.userId,
      topicId: body.topicId,
      content: body.content,
      kind: body.kind,
      sourceMessageId: body.sourceMessageId,
    });
    return { memory };
  });
}
