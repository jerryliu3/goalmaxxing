import { z } from "zod";
import {
  ApiRouteError,
  apiSuccessResponse,
  requireAuthenticatedRequestContext,
  withRoute,
} from "@/lib/api/route";
import { revokeExternalApiKey } from "@/lib/external-tools/api-keys";
import { requireExternalToolsEnabled } from "@/lib/external-tools/auth";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";

const idSchema = z.uuid();

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  return withRoute(async ({ correlationId }) => {
    const { userId } = await requireAuthenticatedRequestContext(request, {
      unauthorizedMessage: "Sign in to revoke this personal API key.",
    });
    requireExternalToolsEnabled();

    const { id } = await context.params;
    const parsedId = idSchema.safeParse(id);
    if (!parsedId.success) {
      throw new ApiRouteError(400, "validation_failed", "API key ID must be a valid UUID.");
    }

    const result = await revokeExternalApiKey({
      admin: createAdminClient(),
      userId,
      keyId: parsedId.data,
    });
    return apiSuccessResponse(result, correlationId);
  });
}
