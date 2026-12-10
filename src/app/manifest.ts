import type { MetadataRoute } from "next";
import { DEFAULT_THEME_ID, getTheme } from "@cadence/shared/brand";
import { appIconHref } from "@/lib/brand/app-icon";

export default function manifest(): MetadataRoute.Manifest {
  const style = getTheme(DEFAULT_THEME_ID);
  return {
    id: "/",
    name: "Goalmaxxing",
    short_name: "Goalmaxxing",
    description: "Personal goal tracking with insights and social accountability.",
    start_url: "/calendar",
    scope: "/",
    display: "standalone",
    background_color: style.backgroundColor,
    theme_color: style.themeColor,
    icons: [
      {
        src: appIconHref(style.id),
        sizes: "any",
        type: "image/svg+xml",
        purpose: "any",
      },
      {
        src: appIconHref(style.id),
        sizes: "any",
        type: "image/svg+xml",
        purpose: "maskable",
      },
    ],
  };
}
