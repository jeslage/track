import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { RouterProvider } from "@tanstack/react-router";
import { ThemeProvider } from "next-themes";
import { StrictMode, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { IntlProvider } from "use-intl";
import { ZoneProvider } from "@/components/zone-context";
import { api, onExternalChange } from "@/lib/api";
import { messagesFor } from "@/lib/i18n";
import { useSession } from "@/lib/session";
import { router } from "./router";
import "./styles.css";

// In the desktop app the window has no native title bar; the styles need to know the platform.
if (window.track) document.documentElement.dataset.desktop = window.track.platform;

const queryClient = new QueryClient({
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
  const locale = session.data?.locale ?? "en";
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
