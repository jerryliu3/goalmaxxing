import { NextResponse } from "next/server";
import { withRoute } from "@/lib/api/route";
import { getServerEnv } from "@/lib/env";
import { areExternalToolsEnabled, getFeatureFlags } from "@/lib/feature-flags";

export const runtime = "nodejs";

function publicMobileFlags() {
  const flags = getFeatureFlags();
  return {
    crossMonthMovesEnabled: flags.crossMonthMovesEnabled,
    xpEnabled: flags.xpEnabled,
    socialEnabled: flags.socialEnabled,
    integrationsEnabled: flags.integrationsEnabled,
    journeyEnabled: flags.journeyEnabled,
    digestEnabled: flags.digestEnabled,
    coachEnabled: flags.coachEnabled,
  };
}

export async function GET() {
  return withRoute(async () => {
    const env = getServerEnv();
    return NextResponse.json(
      {
        schemaVersion: "1",
        externalToolsEnabled: areExternalToolsEnabled(),
        flags: publicMobileFlags(),
        minSupportedAppVersion: env.MOBILE_MIN_SUPPORTED_APP_VERSION ?? null,
        integrationsRolloutStage: env.INTEGRATIONS_ROLLOUT_STAGE,
      },
      {
        headers: {
          "Cache-Control": "public, max-age=60, s-maxage=300, stale-while-revalidate=3600",
          "CDN-Cache-Control": "public, s-maxage=300, stale-while-revalidate=3600",
        },
      }
    );
  });
}
