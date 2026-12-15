import { can, workdayHours } from "@track/core";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { AppSidebar } from "@/components/app-sidebar";
import { AutoRefresh } from "@/components/auto-refresh";
import { ClientEditorProvider } from "@/components/client-editor";
import { CommandMenuProvider } from "@/components/command-menu";
import { EntryEditorProvider } from "@/components/entry-editor";
import { HideOnPath } from "@/components/hide-on-path";
import { ProjectEditorProvider } from "@/components/project-editor";
import { StartTimer } from "@/components/start-timer";
import { StatusBar } from "@/components/status-bar";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { ZoneProvider } from "@/components/zone-context";
import { ZoneCookie } from "@/components/zone-cookie";
import { accountsEnabled } from "@/lib/auth-mode";
import {
  getCapabilities,
  getClientChoices,
  getClientPalette,
  getMergeTargets,
  getRecentProjects,
  getRunningTimers,
  getSearchIndex,
  getTrackableProjects,
} from "@/lib/data";
import { currentSession } from "@/lib/session";
import { sidebarTitle } from "@/lib/sidebar-title";
import { version } from "../../package.json";

// The status bar reads the database, so never prerender the layout.
export const dynamic = "force-dynamic";

// The tab titles of the app's pages: "{page} | {sidebar title}". The bare pages (/login, ...) keep the root layout's static "track", so they stay prerenderable.
export function generateMetadata(): Metadata {
  const name = sidebarTitle();
  return { title: { default: name, template: `%s | ${name}` } };
}

/** The app: sidebar, status bar and the editors every page shares. Not around /login and /device (see the root layout). */
export default async function AppLayout({ children }: { children: ReactNode }) {
  // Without a session nothing of the app is shown, and none of its data is read: the pages redirect to the login.
  const session = await currentSession();
  if (!session) return children;
  const caps = getCapabilities(session.actor);
  const running = getRunningTimers(session.actor)[0] ?? null;
  return (
    <ZoneProvider zone={session.zone}>
      <EntryEditorProvider projects={getTrackableProjects(session.actor)}>
        <ClientEditorProvider palette={getClientPalette(session.actor)}>
          <ProjectEditorProvider
            clients={getClientChoices(session.actor)}
            allowNoClient={can(session.actor, "project:create")}
            targets={getMergeTargets(session.actor)}
            hoursPerDay={workdayHours()}
          >
            <CommandMenuProvider
              options={{
                index: getSearchIndex(session.actor),
                running,
                recent: running ? [] : getRecentProjects(session.actor, 3),
                canTrack: caps.canTrack,
                canCreateClient: caps.canManageClients,
                canCreateProject: caps.canCreateProject || caps.createInClients.length > 0,
                showMembers: accountsEnabled() && caps.canInvite,
                accounts: accountsEnabled(),
              }}
            >
              <SidebarProvider>
                <AppSidebar
                  title={sidebarTitle()}
                  version={version}
                  account={session.email ? { email: session.email, name: session.name ?? null } : undefined}
                  showMembers={accountsEnabled() && can(session.actor, "member:invite")}
                >
                  <StartTimer />
                </AppSidebar>
                <SidebarInset>
                  {/* pages render a <header> and then their content as siblings: the header spans the area, the rest is capped */}
                  <div className="flex-1 [&>*:not(header)]:mx-auto [&>*:not(header)]:max-w-6xl">{children}</div>
                  <AutoRefresh />
                  {accountsEnabled() && <ZoneCookie zone={session.zone} />}
                  {/* the dashboard has its own timer card */}
                  <HideOnPath path="/">
                    <StatusBar />
                  </HideOnPath>
                </SidebarInset>
              </SidebarProvider>
            </CommandMenuProvider>
          </ProjectEditorProvider>
        </ClientEditorProvider>
      </EntryEditorProvider>
    </ZoneProvider>
  );
}
