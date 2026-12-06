import { z } from "zod";
import { ApiRouteError, parseJsonBody } from "@/lib/api/route";
import { coachParam, withCoachRoute } from "@/lib/coach/api";
import { deleteCoachMemory, updateCoachMemory } from "@/lib/coach/memories";

const mutationSchema = z
  .object({
    version: z.number().int().nonnegative(),
    content: z.string().trim().min(1).max(1000).optional(),
  })
  .strict();

async function handle(request: Request, params: { params: Promise<{ id: string }> }) {
  return withCoachRoute(request, async (context) => {
    const id = await coachParam(params);
    const body = await parseJsonBody({ request, schema: mutationSchema });
    if (request.method === "DELETE") {
      await deleteCoachMemory({
        admin: context.admin,
        userId: context.userId,
        memoryId: id,
        version: body.version,
      });
      return { updated: true };
    }
    if (!body.content) {
      throw new ApiRouteError(400, "validation_failed", "Memory content is required.");
    }
    await updateCoachMemory({
      admin: context.admin,
      userId: context.userId,
      memoryId: id,
      version: body.version,
      content: body.content,
    });
    return { updated: true };
  });
}

export const PATCH = handle;
export const DELETE = handle;
