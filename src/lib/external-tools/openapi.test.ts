import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/env", () => ({
  getPublicEnv: () => ({ NEXT_PUBLIC_APP_URL: "https://goalmaxxing.app" }),
}));
vi.mock("@/lib/supabase/config", () => ({
  getSupabaseConfig: () => ({ supabaseUrl: "https://project.supabase.co" }),
}));

import { httpRoutes } from "./catalog";
import { buildExternalOpenApi } from "./openapi";

describe("buildExternalOpenApi", () => {
  it("emits typed 200/201 response schemas and tags for every external route", () => {
    const spec = buildExternalOpenApi();
    expect(spec.openapi).toBe("3.1.0");
    expect(spec.tags.length).toBeGreaterThanOrEqual(5);
    expect(spec.components.securitySchemes.bearerAuth).toMatchObject({ type: "http", scheme: "bearer" });

    for (const route of httpRoutes) {
      const pathEntry = spec.paths[route.path] as Record<string, Record<string, unknown>> | undefined;
      expect(pathEntry).toBeDefined();
      const op = pathEntry?.[route.method.toLowerCase()];
      expect(op).toBeDefined();
      expect(op?.operationId).toBe(route.operation);
      const responses = op?.responses as Record<string, { content?: { "application/json"?: { schema?: Record<string, unknown> } } }>;
      const successStatus = route.operation.startsWith("create_") ? "201" : "200";
      const successSchema = responses[successStatus]?.content?.["application/json"]?.schema;
      expect(successSchema).toBeDefined();
      expect(successSchema?.properties).toBeDefined();
      expect((successSchema?.properties as Record<string, unknown>)?.schemaVersion).toBeDefined();
    }

    const forecastOp = (spec.paths["/goals/forecast"] as Record<string, { parameters?: Array<{ name: string; style?: string; explode?: boolean }> }>).get;
    const horizonsParam = forecastOp.parameters?.find((param) => param.name === "horizonsDays");
    expect(horizonsParam).toMatchObject({ style: "form", explode: false });

    const deleteMemOp = (spec.paths["/coach/memories/{memoryId}"] as Record<string, { parameters?: Array<{ name: string; in: string; required: boolean }> }>).delete;
    expect(deleteMemOp.parameters?.find((param) => param.name === "version")).toMatchObject({ in: "query", required: true });
  });
});
