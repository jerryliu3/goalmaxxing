import type { Metadata, Viewport } from "next";
import Script from "next/script";
import { Toaster } from "sonner";
import { DEFAULT_THEME_ID, getTheme } from "@cadence/shared/brand";
import { UiStyleProvider } from "@/components/brand/ui-style-provider";
import { APP_BOOT_PRELOAD_SCRIPT } from "@/components/layout/app-boot-preload";
import { appIconHref } from "@/lib/brand/app-icon";
import { FONT_VARIABLE_CLASSES } from "@/lib/brand/fonts";
import "./globals.css";

const metadataBase = (() => {
  const configured = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (!configured) {
    return undefined;
  }
  try {
    const url = new URL(configured);
    return new URL(url.origin);
  } catch {
    return undefined;
  }
})();

const defaultStyle = getTheme(DEFAULT_THEME_ID);
const defaultIconUrl = appIconHref(defaultStyle.id);

export const metadata: Metadata = {
  title: "Goalmaxxing",
  description: "Personal goal tracking with insights and social accountability.",
  applicationName: "Goalmaxxing",
  metadataBase,
  appleWebApp: {
    capable: true,
    statusBarStyle: defaultStyle.statusBarStyle,
    title: "Goalmaxxing",
  },
  icons: {
    icon: { url: defaultIconUrl, type: "image/svg+xml" },
    apple: { url: defaultIconUrl, type: "image/svg+xml" },
  },
};

export const viewport: Viewport = {
  themeColor: defaultStyle.backgroundColor,
  viewportFit: "cover",
  maximumScale: 1,
  minimumScale: 1,
  userScalable: false,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      data-ui-style={defaultStyle.id}
      data-appearance={defaultStyle.appearance}
      className={`${FONT_VARIABLE_CLASSES} h-full antialiased`}
      suppressHydrationWarning
    >
      <body
        className="min-h-full bg-background text-foreground flex flex-col"
        suppressHydrationWarning
      >
        <Script
          id="gm-app-boot-preload"
          strategy="beforeInteractive"
          dangerouslySetInnerHTML={{ __html: APP_BOOT_PRELOAD_SCRIPT }}
        />
        <UiStyleProvider initialStyleId={defaultStyle.id}>
          {children}
        </UiStyleProvider>
        <Toaster position="bottom-right" richColors />
      </body>
    </html>
  );
}
