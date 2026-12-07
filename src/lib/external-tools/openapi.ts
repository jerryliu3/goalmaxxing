import { z } from "zod";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { externalResourceUrl } from "./oauth";
import { operationSchemas } from "./schemas";
import { operationResponseSchemas } from "./response-schemas";
import { httpRoutes, operationMetadata } from "./catalog";

function schemaToOpenApi(zodSchema: z.ZodType, io: "input" | "output") {
  const schema = z.toJSONSchema(zodSchema, { io, unrepresentable: "any" }) as {
    properties?: Record<string, unknown>;
    required?: string[];
    $schema?: string;
    [key: string]: unknown;
  };
  delete schema.$schema;
  return schema;
}

export function buildExternalOpenApi() {
  const paths: Record<string, Record<string, unknown>> = {};
  const tags = new Set<string>();
  for (const route of httpRoutes) {
    const metadata = operationMetadata[route.operation];
    tags.add(metadata.tag);
    const schema = schemaToOpenApi(operationSchemas[route.operation], "input");
    const responseSchema = schemaToOpenApi(operationResponseSchemas[route.operation], "output");
    const pathKeys = [...route.path.matchAll(/\{(\w+)\}/g)].map(match => match[1]);
    const parameters: Array<Record<string, unknown>> = pathKeys.map(name => ({ name, in: "path", required: true, schema: { type: "string", format: "uuid" } }));
    for (const name of pathKeys) { if (schema.properties) delete schema.properties[name]; schema.required = schema.required?.filter(key => key !== name); }
    const successStatus = route.operation.startsWith("create_") ? "201" : "200";
    const operation: Record<string, unknown> = {
      operationId: route.operation,
      tags: [metadata.tag],
      summary: metadata.title,
      description: metadata.description,
      security: [{ oauth: ["openid"] }, { bearerAuth: [] }],
      parameters,
      responses: {
        [successStatus]: {
          description: "Successful account operation.",
          content: { "application/json": { schema: responseSchema } },
        },
        ...Object.fromEntries(
          ["400", "401", "403", "404", "409", "413", "422", "429", "503"].map(status => [
            status,
            {
              description: "Typed error with code, message and correlationId.",
              content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } },
            },
          ])
        ),
      },
    };
    if (route.method === "GET" || route.method === "DELETE") {
      for (const [name, property] of Object.entries(schema.properties ?? {})) {
        const isArray = typeof property === "object" && property !== null && (property as { type?: unknown }).type === "array";
        parameters.push({
          name,
          in: "query",
          required: schema.required?.includes(name) ?? false,
          schema: property,
          ...(isArray ? { style: "form", explode: false } : {}),
        });
      }
    } else operation.requestBody = { required: true, content: { "application/json": { schema } } };
    (paths[route.path] ??= {})[route.method.toLowerCase()] = operation;
  }
  const { supabaseUrl } = getSupabaseConfig();
  return {
    openapi: "3.1.0",
    info: {
      title: "Goalmaxxing Account API",
      version: "1.0.0",
      description: "Deterministic account, briefing, horizon forecast, recovery, planner, and read-only Duo partner operations shared with Goalmaxxing MCP. Zero Goalmaxxing LLM calls. Goal updates are full definitions; read the goal first and preserve unchanged fields. OAuth grants existing account access, not fine-grained per-tool database scopes.",
    },
    tags: Array.from(tags).map(name => ({ name })),
    servers: [{ url: externalResourceUrl("/api/v1") }],
    paths,
    components: {
      securitySchemes: {
        oauth: { type: "oauth2", flows: { authorizationCode: { authorizationUrl: `${supabaseUrl}/auth/v1/oauth/authorize`, tokenUrl: `${supabaseUrl}/auth/v1/oauth/token`, scopes: { openid: "Connect your existing Goalmaxxing account" } } } },
        bearerAuth: { type: "http", scheme: "bearer", description: "Goalmaxxing Personal API Key (gmx_pat_...) created in Settings -> Integrations." },
      },
      schemas: { Error: { type: "object", required: ["code", "message", "correlationId"], properties: { code: { type: "string" }, message: { type: "string" }, correlationId: { type: "string" }, details: { type: "object", additionalProperties: true } } } },
    },
  };
}
