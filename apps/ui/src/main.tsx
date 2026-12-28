import { MutationCache, QueryCache, QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { RouterProvider } from "@tanstack/react-router";
import { pickLocale } from "@track/shared/locales";
import { ThemeProvider } from "next-themes";
import { StrictMode, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { IntlProvider } from "use-intl";
import { ZoneProvider } from "@/components/zone-context";
import { api, onExternalChange } from "@/lib/api";
import { handleAuthError } from "@/lib/auth-gate";
import { messagesFor } from "@/lib/i18n";
import { useSession } from "@/lib/session";
import { isDesktop } from "@/lib/target";
import { router } from "./router";
import "./styles.css";

// In the desktop app the window has no native title bar; the styles need to know the platform.
if (window.track) document.documentElement.dataset.desktop = window.track.platform;
// On the web the server needs the browser's zone for people who have not chosen one (what the Next dashboard's `tz` cookie did).
if (!isDesktop)
  // biome-ignore lint/suspicious/noDocumentCookie: one small cookie the server reads; the Cookie Store API adds nothing here
  document.cookie = `tz=${encodeURIComponent(Intl.DateTimeFormat().resolvedOptions().timeZone)}; path=/; max-age=31536000; samesite=lax`;

const queryClient = new QueryClient({
  queryCache: new QueryCache({ onError: (e) => handleAuthError(e) }),
  mutationCache: new MutationCache({ onError: (e) => handleAuthError(e) }),
  defaultOptions: { queries: { staleTime: 5_000, refetchOnWindowFocus: true, retry: false } },
});
// Another process (the CLI, a sync) or another window changed the data: everything on screen may be stale.
onExternalChange(() => void queryClient.invalidateQueries());

/** The chosen color theme as `data-theme` on <html> (the default theme sets no attribute). */
function ThemeAttribute() {
  const prefs = useQuery({ queryKey: ["preferences.get"], queryFn: () => api.preferences.get() });
  const theme = prefs.data?.theme;
  useEffect(() => {
    if (!theme) return;
    const root = document.documentElement;
    if (theme === "default") root.removeAttribute("data-theme");
    else root.setAttribute("data-theme", theme);
  }, [theme]);
  return null;
}

function Root() {
  const session = useSession();
  if (session.isPending) return null;
  // Signed out (the sign-in pages) there is no stored language yet: follow the browser.
  const locale = session.data?.locale ?? pickLocale(undefined, undefined, navigator.languages.join(","));
  return (
    <IntlProvider
      locale={locale === "en" ? "en-GB" : locale}
      messages={messagesFor(locale)}
      timeZone={session.data?.zone}
    >
      <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
        <ThemeAttribute />
        <ZoneProvider zone={session.data?.zone ?? "UTC"}>
          <RouterProvider router={router} context={{ queryClient }} />
        </ZoneProvider>
      </ThemeProvider>
    </IntlProvider>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <Root />
    </QueryClientProvider>
  </StrictMode>,
);
