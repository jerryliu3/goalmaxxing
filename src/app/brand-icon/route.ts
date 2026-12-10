import { getTheme } from "@cadence/shared/brand";
import { buildAppIconSvg } from "@/lib/brand/app-icon";
import { parseUiStyleId } from "@/lib/brand/ui-style";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const theme = getTheme(parseUiStyleId(searchParams.get("style")));
  return new Response(buildAppIconSvg(theme.themeColor), {
    headers: {
      "Content-Type": "image/svg+xml; charset=utf-8",
      "Cache-Control": "public, max-age=86400, s-maxage=86400, stale-while-revalidate=604800",
    },
  });
}
