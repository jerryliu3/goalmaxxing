import Link from "next/link";
import { httpRoutes, operationMetadata } from "@/lib/external-tools/catalog";

const TAG_ORDER = [
  "Account",
  "Briefings & Forecasts",
  "Coach",
  "Goals",
  "Planner & Recovery",
  "Tasks",
  "Social",
] as const;

const WORKFLOW_RECIPES = [
  {
    title: "Daily planning check-in",
    steps: [
      "GET /api/v1/account (or get_account) to resolve timezone and today.",
      "GET /api/v1/briefing?kind=daily (or get_briefing) for yesterday's recap, today's sessions, recoverable misses, unscheduled goals, and calendar tasks.",
      "GET /api/v1/goals/forecast?horizonsDays=1,7,30,90 to highlight urgent deadlines and open workload.",
      "Apply user-approved changes via PUT /api/v1/completions, POST /api/v1/tasks, or POST /api/v1/planner/preview -> /publish.",
    ],
  },
  {
    title: "Weekly recap & replan",
    steps: [
      "GET /api/v1/briefing?kind=weekly for last week's recap and this week's placed work.",
      "GET /api/v1/insights for historical weekday and category completion patterns.",
      "GET /api/v1/planner/recovery?rebalance=true for slipped sessions still inside their credit window.",
      "Preview schedule adjustments with POST /api/v1/planner/preview, present the diff, and submit the exact returned publishRequest to POST /api/v1/planner/publish.",
    ],
  },
  {
    title: "Goal horizon & Duo partner review",
    steps: [
      "GET /api/v1/goals/forecast?horizonsDays=1,7,30,90 (or any custom horizonsDays list) to inspect near-, medium-, and long-term commitments.",
      "GET /api/v1/social/team to discover your active Duo partner's subjectUserId.",
      "Pass subjectUserId to /progress, /insights, /goals, or /goals/forecast to review partner progress without accessing private planner schedules.",
    ],
  },
] as const;

export default function DevelopersPage() {
  const routesByTag = TAG_ORDER.map((tag) => ({
    tag,
    routes: httpRoutes.filter((route) => operationMetadata[route.operation].tag === tag),
  })).filter((group) => group.routes.length > 0);

  return (
    <main className="mx-auto max-w-5xl space-y-12 px-6 py-16">
      <header className="space-y-4">
        <Link href="/" className="text-sm text-muted-foreground hover:underline">
          Goalmaxxing
        </Link>
        <h1 className="type-hero text-4xl">Bring your own assistant</h1>
        <p className="max-w-3xl text-lg text-muted-foreground">
          Connect ChatGPT, Claude, Gemini, Muse, Instinct, or your own scripts to your Goalmaxxing goals,
          forecasts, briefings, and planner. Your assistant provides the AI using your own tokens;
          Goalmaxxing enforces canonical account rules and keeps zero AI quota burn.
        </p>
        <div className="flex flex-wrap gap-4 text-sm">
          <Link href="/api/v1/openapi.json" className="underline">
            OpenAPI 3.1 contract (/api/v1/openapi.json)
          </Link>
          <span className="text-muted-foreground">·</span>
          <code>/api/mcp</code>
          <span className="text-muted-foreground">·</span>
          <Link href="/settings?tab=integrations" className="underline">
            Manage connected apps in Settings
          </Link>
        </div>
      </header>

      <section className="grid gap-6 md:grid-cols-2">
        <div className="space-y-3 rounded-xl border p-6">
          <h2 className="type-heading text-2xl">Connect via MCP</h2>
          <p className="text-sm text-muted-foreground">
            Add your Goalmaxxing origin followed by <code>/api/mcp</code> as a remote Streamable HTTP MCP
            server. Choose OAuth when prompted, sign in, and approve access.
          </p>
          <ul className="list-disc space-y-1.5 pl-5 text-sm text-muted-foreground">
            <li>Stateless HTTP POST JSON transport with OAuth 2.1 + PKCE discovery at <code>/.well-known/oauth-protected-resource</code>.</li>
            <li>Exposes all {httpRoutes.length} account tools plus workflow prompts (<code>daily_checkin_and_plan</code>, <code>weekly_recap_and_plan</code>, <code>goal_horizon_forecast</code>, <code>missed_session_recovery</code>, <code>partner_checkin</code>, <code>coach_memory_sync</code>).</li>
            <li>Supported hosts include ChatGPT (developer-mode custom connector), Claude remote connectors, and Gemini CLI.</li>
          </ul>
        </div>

        <div className="space-y-3 rounded-xl border p-6">
          <h2 className="type-heading text-2xl">Use the OpenAPI REST API</h2>
          <p className="text-sm text-muted-foreground">
            Import <code>/api/v1/openapi.json</code> into Custom GPT Actions, Muse/Instinct HTTP tool
            configurations, or personal automation scripts, and pass <code>Authorization: Bearer &lt;token&gt;</code>{" "}
            using either OAuth 2.1 or a revocable Personal API key (<code>gmx_pat_…</code>) created in Settings.
          </p>
          <ul className="list-disc space-y-1.5 pl-5 text-sm text-muted-foreground">
            <li>Full JSON request and response schemas for every <code>200</code>/<code>201</code> endpoint and typed error body.</li>
            <li>Create or revoke Personal API keys under <Link href="/settings?tab=integrations" className="underline">Settings → Integrations</Link> for agents that need static bearer auth.</li>
            <li>Comma-separated array query parameters (e.g., <code>?horizonsDays=1,7,30,90</code>).</li>
            <li>Cookie-only requests, service-role keys, and internal AI endpoints are rejected.</li>
          </ul>
        </div>
      </section>

      <section className="space-y-4">
        <h2 className="type-heading text-2xl">Assistant workflows</h2>
        <div className="grid gap-4 md:grid-cols-3">
          {WORKFLOW_RECIPES.map((recipe) => (
            <div key={recipe.title} className="space-y-2 rounded-xl border p-5">
              <h3 className="font-medium">{recipe.title}</h3>
              <ol className="list-decimal space-y-1.5 pl-4 text-xs text-muted-foreground">
                {recipe.steps.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
            </div>
          ))}
        </div>
      </section>

      <section className="space-y-6">
        <div className="space-y-2">
          <h2 className="type-heading text-2xl">Public API directory</h2>
          <p className="text-sm text-muted-foreground">
            Every HTTP endpoint under <code>/api/v1</code> maps 1:1 to an MCP tool with identical validation
            and ownership checks.
          </p>
        </div>
        {routesByTag.map(({ tag, routes }) => (
          <div key={tag} className="space-y-3">
            <h3 className="type-heading text-lg">{tag}</h3>
            <div className="overflow-x-auto rounded-xl border">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b">
                    <th className="px-4 py-3">Method</th>
                    <th className="px-4 py-3">Endpoint</th>
                    <th className="px-4 py-3">MCP tool</th>
                    <th className="px-4 py-3">Mode</th>
                    <th className="px-4 py-3">Description</th>
                  </tr>
                </thead>
                <tbody>
                  {routes.map((route) => {
                    const meta = operationMetadata[route.operation];
                    return (
                      <tr key={`${route.method}:${route.path}`} className="border-b last:border-b-0">
                        <td className="px-4 py-3 font-mono text-xs">{route.method}</td>
                        <td className="px-4 py-3 font-mono text-xs">/api/v1{route.path}</td>
                        <td className="px-4 py-3 font-mono text-xs">{route.operation}</td>
                        <td className="px-4 py-3 text-xs text-muted-foreground">
                          {meta.readOnly ? "Read" : "Write"}
                        </td>
                        <td className="px-4 py-3 text-xs text-muted-foreground">
                          <span className="font-medium text-foreground">{meta.title}.</span> {meta.description}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        ))}
      </section>

      <section className="space-y-3 rounded-xl border p-6">
        <h2 className="type-heading text-2xl">Safety, concurrency &amp; Duo partner privacy</h2>
        <p className="text-sm text-muted-foreground">
          Use a stable <code>requestId</code> UUID when creating goals or tasks and retry with identical input.
          Read a goal before replacing its definition and pass its <code>updated_at</code> as{" "}
          <code>expectedUpdatedAt</code>. Always preview a stable plan and present diffs before submitting its
          returned <code>publishRequest</code>. Duo partner reads (<code>subjectUserId</code>) require an
          active team partnership and never expose partner calendar placements.
        </p>
      </section>
    </main>
  );
}
