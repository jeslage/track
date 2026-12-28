import type { QueryClient } from "@tanstack/react-query";
import {
  createBrowserHistory,
  createHashHistory,
  createRootRouteWithContext,
  createRoute,
  createRouter,
} from "@tanstack/react-router";
import type { ReactNode } from "react";
import { AppShell } from "@/components/app-shell";
import { parseSearch, stringifySearch, stringSearch } from "@/lib/search";
import { isDesktop } from "@/lib/target";
import { ClientDetailPage } from "@/routes/client-detail";
import { ClientsPage } from "@/routes/clients";
import { DashboardPage } from "@/routes/dashboard";
import { EntriesPage, validateEntriesSearch } from "@/routes/entries";
import { ProjectDetailPage } from "@/routes/project-detail";
import { ProjectsPage } from "@/routes/projects";
import { ReportsPage } from "@/routes/reports";
import { SettingsPage } from "@/routes/settings";

const root = createRootRouteWithContext<{ queryClient: QueryClient }>()({ component: AppShell });

const dashboard = createRoute({
  getParentRoute: () => root,
  path: "/",
  validateSearch: stringSearch,
  component: DashboardPage,
});
const entries = createRoute({
  getParentRoute: () => root,
  path: "/entries",
  validateSearch: validateEntriesSearch,
  component: EntriesPage,
});

const list = <P extends string>(path: P, component: () => ReactNode) =>
  createRoute({ getParentRoute: () => root, path, validateSearch: stringSearch, component });

const routeTree = root.addChildren([
  dashboard,
  entries,
  list("/projects/$key", ProjectDetailPage),
  list("/projects", ProjectsPage),
  list("/clients/$slug", ClientDetailPage),
  list("/clients", ClientsPage),
  list("/reports", ReportsPage),
  list("/settings", SettingsPage),
]);

// Hash history in the desktop app (it loads the page from its own protocol, where there are no paths to route); real
// paths on the web, where invitation, reset and device links are paths.
export const router = createRouter({
  routeTree,
  history: isDesktop ? createHashHistory() : createBrowserHistory(),
  parseSearch,
  stringifySearch,
  context: { queryClient: undefined as unknown as QueryClient },
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
