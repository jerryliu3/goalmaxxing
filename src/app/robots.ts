import type { MetadataRoute } from "next";

const appUrl = process.env.NEXT_PUBLIC_APP_URL?.trim() || "https://goalmaxxing.xyz";

const DISALLOWED_PATHS = [
  "/api/",
  "/admin/",
  "/oauth/",
  "/brand-icon",
  "/calendar",
  "/checklist",
  "/tasks",
  "/goals",
  "/growth",
  "/social",
  "/settings",
  "/coach",
  "/app",
  "/demo",
  "/ux",
  "/prototype",
];

const AI_SCRAPER_AGENTS = [
  "GPTBot",
  "ChatGPT-User",
  "CCBot",
  "ClaudeBot",
  "anthropic-ai",
  "Google-Extended",
  "Bytespider",
  "PerplexityBot",
];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/", "/login", "/signup", "/privacy", "/terms", "/developers", "/user/"],
        disallow: DISALLOWED_PATHS,
      },
      ...AI_SCRAPER_AGENTS.map((userAgent) => ({
        userAgent,
        disallow: ["/"],
      })),
    ],
    sitemap: `${appUrl.replace(/\/+$/, "")}/sitemap.xml`,
  };
}
