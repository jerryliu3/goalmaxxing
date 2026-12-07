import {
  apiSuccessResponse,
  parseJsonBody,
  requireAuthenticatedRequestContext,
  withRoute,
} from "@/lib/api/route";
import {
  createExternalApiKey,
  createExternalApiKeySchema,
  listExternalApiKeys,
} from "@/lib/external-tools/api-keys";
import { requireExternalToolsEnabled } from "@/lib/external-tools/auth";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";

export async function GET(request: Request) {
  return withRoute(async ({ correlationId }) => {
    const { userId } = await requireAuthenticatedRequestContext(request, {
      unauthorizedMessage: "Sign in to view your personal API keys.",
    });
    requireExternalToolsEnabled();

    const keys = await listExternalApiKeys({
      admin: createAdminClient(),
      userId,
    });
    return apiSuccessResponse({ keys }, correlationId);
  });
}

export async function POST(request: Request) {
  return withRoute(async ({ correlationId }) => {
    const { userId } = await requireAuthenticatedRequestContext(request, {
      unauthorizedMessage: "Sign in to create a personal API key.",
    });
    requireExternalToolsEnabled();

    const body = await parseJsonBody({
      request,
      schema: createExternalApiKeySchema,
    });

    const created = await createExternalApiKey({
      admin: createAdminClient(),
      userId,
      name: body.name,
      expiresInDays: body.expiresInDays ?? null,
    });
    return apiSuccessResponse(created, correlationId, 201);
  });
}
