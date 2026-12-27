import { BriefcaseIcon, BuildingsIcon, FileTextIcon, SquaresFourIcon, TimerIcon } from "@phosphor-icons/react";
import { Link, Outlet, useRouterState } from "@tanstack/react-router";
import { useTranslations } from "use-intl";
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
        <Outlet />
      </SidebarInset>
    </SidebarProvider>
  );
}
