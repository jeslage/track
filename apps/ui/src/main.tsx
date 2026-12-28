import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider } from "@tanstack/react-router";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { IntlProvider } from "use-intl";
import { ZoneProvider } from "@/components/zone-context";
import { onExternalChange } from "@/lib/api";
import { messagesFor } from "@/lib/i18n";
import { useSession } from "@/lib/session";
import { router } from "./router";
import "./styles.css";

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 5_000, refetchOnWindowFocus: true, retry: false } },
});
// Another process (the CLI, a sync) or another window changed the data: everything on screen may be stale.
onExternalChange(() => void queryClient.invalidateQueries());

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
      <ZoneProvider zone={session.data?.zone ?? "UTC"}>
        <RouterProvider router={router} context={{ queryClient }} />
      </ZoneProvider>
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
