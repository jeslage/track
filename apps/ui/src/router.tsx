import type { QueryClient } from "@tanstack/react-query";
import {
  createBrowserHistory,
  createHashHistory,
  createRootRouteWithContext,
  createRoute,
  createRouter,
  Outlet,
} from "@tanstack/react-router";
import type { ReactNode } from "react";
import { AppShell } from "@/components/app-shell";
import { parseSearch, stringifySearch, stringSearch } from "@/lib/search";
import { isDesktop } from "@/lib/target";
import { DevicePage } from "@/routes/auth/device";
import { ForgotPasswordPage } from "@/routes/auth/forgot";
import { JoinPage } from "@/routes/auth/join";
import { LoginPage } from "@/routes/auth/login";
import { ResetPasswordPage } from "@/routes/auth/reset";
import { ClientDetailPage } from "@/routes/client-detail";
import { ClientsPage } from "@/routes/clients";
import { DashboardPage } from "@/routes/dashboard";
import { EntriesPage, validateEntriesSearch } from "@/routes/entries";
import { MemberDetailPage } from "@/routes/member-detail";
import { MembersPage } from "@/routes/members";
import { ProjectDetailPage } from "@/routes/project-detail";
import { ProjectsPage } from "@/routes/projects";
import { ReportsPage } from "@/routes/reports";
import { SettingsPage } from "@/routes/settings";
import { SettingsAccountPage } from "@/routes/settings-account";
import { SettingsDevicesPage } from "@/routes/settings-devices";

const root = createRootRouteWithContext<{ queryClient: QueryClient }>()({ component: Outlet });

// Everything in the app sits in the shell (sidebar, status bar); the sign-in pages do not.
const app = createRoute({ getParentRoute: () => root, id: "app", component: AppShell });

const dashboard = createRoute({
  getParentRoute: () => app,
  path: "/",
  validateSearch: stringSearch,
  component: DashboardPage,
});
const entries = createRoute({
  getParentRoute: () => app,
  path: "/entries",
  validateSearch: validateEntriesSearch,
  component: EntriesPage,
});

const list = <P extends string>(path: P, component: () => ReactNode) =>
  createRoute({ getParentRoute: () => app, path, validateSearch: stringSearch, component });

// Pages for people who are not signed in yet (web only); they never show in the desktop app, which has no login.
const bare = <P extends string>(path: P, component: () => ReactNode) =>
  createRoute({ getParentRoute: () => root, path, validateSearch: stringSearch, component });

const routeTree = root.addChildren([
  app.addChildren([
    dashboard,
    entries,
    list("/projects/$key", ProjectDetailPage),
    list("/projects", ProjectsPage),
    list("/clients/$slug", ClientDetailPage),
    list("/clients", ClientsPage),
    list("/reports", ReportsPage),
    list("/members/$userId", MemberDetailPage),
    list("/members", MembersPage),
    list("/settings/account", SettingsAccountPage),
    list("/settings/devices", SettingsDevicesPage),
    list("/settings", SettingsPage),
  ]),
  bare("/login", LoginPage),
  bare("/forgot-password", ForgotPasswordPage),
  bare("/reset-password", ResetPasswordPage),
  bare("/invite/$id", JoinPage),
  bare("/device", DevicePage),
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
