import type { Metadata } from "next";
import { Instrument_Sans } from "next/font/google";
import { NextIntlClientProvider } from "next-intl";
import { getLocale } from "next-intl/server";
import type { ReactNode } from "react";
import { ThemeProvider } from "@/components/theme-provider";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import "./globals.css";
import { currentTheme } from "@/lib/session";
import { DEFAULT_THEME } from "@/lib/themes";
import { cn } from "@/lib/utils";

// Self-hosted by Next at build time; the preset's `--font-sans` in globals.css reads this variable.
const instrumentSans = Instrument_Sans({ subsets: ["latin"], variable: "--font-sans" });

export async function generateMetadata(): Promise<Metadata> {
  const theme = await currentTheme();
  return {
    title: { default: "track", template: "%s | track" },
    // One static file per theme, written by `bun run themes`.
    icons: { icon: { url: `/favicons/${theme}.svg`, type: "image/svg+xml" } },
  };
}

/**
 * Only the document, the theme and the toaster. The app's own chrome (sidebar, status bar, the editors) is the layout
 * of the `(app)` route group, so pages outside it, like /login and /device, are bare.
 */
export default async function RootLayout({ children }: { children: ReactNode }) {
  const theme = await currentTheme();
  const locale = await getLocale();
  return (
    <html
      lang={locale}
      className={cn("font-sans", instrumentSans.variable)}
      data-theme={theme === DEFAULT_THEME ? undefined : theme}
      suppressHydrationWarning
    >
      <body>
        <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
          <NextIntlClientProvider>
            <TooltipProvider>
              {children}
              <Toaster />
            </TooltipProvider>
          </NextIntlClientProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
