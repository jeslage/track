import { BriefcaseIcon, BuildingsIcon, FileTextIcon, SquaresFourIcon, TimerIcon } from "@phosphor-icons/react";
import { useQuery } from "@tanstack/react-query";
import { Link, Outlet, useRouterState } from "@tanstack/react-router";
import { useTranslations } from "use-intl";
import { EntryEditorProvider } from "@/components/entry-editor";
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
} from "@/components/ui/sidebar";
import { Toaster } from "@/components/ui/sonner";
import { api } from "@/lib/api";

// The personal pages. Team pages (members, access, organization) exist only in the web build, later.
const items = [
  { to: "/", key: "dashboard", icon: SquaresFourIcon },
  { to: "/entries", key: "entries", icon: TimerIcon },
  { to: "/projects", key: "projects", icon: BriefcaseIcon },
  { to: "/clients", key: "clients", icon: BuildingsIcon },
  { to: "/reports", key: "reports", icon: FileTextIcon },
] as const;

export function AppShell() {
  const t = useTranslations("nav");
  const path = useRouterState({ select: (s) => s.location.pathname });
  const projects = useQuery({ queryKey: ["projects.trackable"], queryFn: () => api.projects.trackable() });
  return (
    <SidebarProvider>
      <Sidebar>
        <SidebarContent>
          <SidebarGroup>
            <SidebarGroupContent>
              <SidebarMenu>
                {items.map(({ to, key, icon: Icon }) => (
                  <SidebarMenuItem key={to}>
                    <SidebarMenuButton isActive={path === to} render={<Link to={to} />}>
                      <Icon />
                      <span>{t(key)}</span>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                ))}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        </SidebarContent>
      </Sidebar>
      <SidebarInset>
        <EntryEditorProvider projects={projects.data ?? []}>
          <Outlet />
        </EntryEditorProvider>
      </SidebarInset>
      <Toaster />
    </SidebarProvider>
  );
}
