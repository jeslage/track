import type { QueryClient } from "@tanstack/react-query";
import { createHashHistory, createRootRouteWithContext, createRoute, createRouter } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { AppShell } from "@/components/app-shell";
import { parseSearch, stringifySearch, stringSearch } from "@/lib/search";
import { ClientDetailPage } from "@/routes/client-detail";
import { ClientsPage } from "@/routes/clients";
import { DashboardPage } from "@/routes/dashboard";
import { EntriesPage, validateEntriesSearch } from "@/routes/entries";
import { NotYet } from "@/routes/not-yet";
import { ProjectDetailPage } from "@/routes/project-detail";
import { ProjectsPage } from "@/routes/projects";

const root = createRootRouteWithContext<{ queryClient: QueryClient }>()({ component: AppShell });

const dashboard = createRoute({ getParentRoute: () => root, path: "/", component: DashboardPage });
const placeholder = <P extends string>(path: P, key: string) =>
  createRoute({ getParentRoute: () => root, path, component: () => <NotYet name={key} /> });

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
  placeholder("/reports", "reports"),
]);

// Hash history: the desktop app loads the page from a file, where there are no paths to route.
export const router = createRouter({
  routeTree,
  history: createHashHistory(),
  parseSearch,
  stringifySearch,
  context: { queryClient: undefined as unknown as QueryClient },
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
