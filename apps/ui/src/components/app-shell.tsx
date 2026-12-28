import {
  BriefcaseIcon,
  BuildingsIcon,
  CaretUpDownIcon,
  FileTextIcon,
  GearSixIcon,
  SquaresFourIcon,
  TimerIcon,
  UsersThreeIcon,
} from "@phosphor-icons/react";
import { useQuery } from "@tanstack/react-query";
import { Link, Outlet, useRouterState } from "@tanstack/react-router";
import { useEffect } from "react";
import { useTranslations } from "use-intl";
import { AccountMenu } from "@/components/account-menu";
import { ClientEditorProvider } from "@/components/client-editor";
import { CommandMenuProvider } from "@/components/command-menu";
import { EntryEditorProvider } from "@/components/entry-editor";
import { Logo } from "@/components/logo";
import { ProjectEditorProvider } from "@/components/project-editor";
import { StartTimer } from "@/components/start-timer";
import { StatusBar } from "@/components/status-bar";
import { ThemeMenu } from "@/components/theme-toggle";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
} from "@/components/ui/sidebar";
import { Toaster } from "@/components/ui/sonner";
import { api } from "@/lib/api";
import { useSession } from "@/lib/session";
import { isWeb } from "@/lib/target";
import { useWebConfig } from "@/lib/web-config";
import { version } from "../../package.json";

// The personal pages; Members is added below for those who may invite (web only).
const items = [
  { to: "/", key: "dashboard", icon: SquaresFourIcon },
  { to: "/entries", key: "entries", icon: TimerIcon },
  { to: "/projects", key: "projects", icon: BriefcaseIcon },
  { to: "/clients", key: "clients", icon: BuildingsIcon },
  { to: "/reports", key: "reports", icon: FileTextIcon },
] as const;

// Same classes as the Next sidebar: the active item uses the theme's blue.
const ITEM =
  "hover:bg-sidebar-foreground/10 hover:text-sidebar-foreground active:bg-sidebar-foreground/15 " +
  "data-active:bg-sidebar-primary data-active:text-sidebar-primary-foreground " +
  "data-active:hover:bg-sidebar-primary data-active:hover:text-sidebar-primary-foreground data-active:active:bg-sidebar-primary";

export function AppShell() {
  const t = useTranslations("nav");
  const path = useRouterState({ select: (s) => s.location.pathname });
  const projects = useQuery({ queryKey: ["projects.trackable"], queryFn: () => api.projects.trackable() });
  const palette = useQuery({ queryKey: ["clients.palette"], queryFn: () => api.clients.palette() });
  const choices = useQuery({ queryKey: ["clients.choices"], queryFn: () => api.clients.choices() });
  const targets = useQuery({ queryKey: ["projects.mergeTargets"], queryFn: () => api.projects.mergeTargets() });
  const caps = useQuery({ queryKey: ["capabilities.get"], queryFn: () => api.capabilities.get() });
  const session = useSession();
  const title = useWebConfig(isWeb).data?.title ?? "track";
  useEffect(() => {
    document.title = title;
  }, [title]);
  return (
    <SidebarProvider>
      <Sidebar>
        <SidebarHeader className="flex h-14 justify-center border-b px-5 py-3 font-bold text-lg">
          <div className="flex items-center gap-2">
            <Logo className="size-5 shrink-0 text-primary" />
            {title}
          </div>
        </SidebarHeader>
        <SidebarContent>
          <SidebarGroup>
            <SidebarGroupContent>
              <SidebarMenu>
                {[
                  ...items,
                  ...(isWeb && caps.data?.canInvite ? [{ to: "/members", key: "members", icon: UsersThreeIcon }] : []),
                ].map(({ to, key, icon: Icon }) => (
                  <SidebarMenuItem key={to}>
                    <SidebarMenuButton
                      className={ITEM}
                      isActive={to === "/" ? path === "/" : path === to || path.startsWith(`${to}/`)}
                      render={<Link to={to} />}
                    >
                      <Icon />
                      <span>{t(key)}</span>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                ))}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        </SidebarContent>
        <SidebarFooter className="gap-2 p-3">
          <StartTimer />
          {session.data?.account ? (
            <AccountMenu account={session.data.account} className={ITEM} />
          ) : (
            <SidebarMenu className="border-t pt-2">
              <SidebarMenuItem>
                <DropdownMenu>
                  <DropdownMenuTrigger render={<SidebarMenuButton isActive={path === "/settings"} className={ITEM} />}>
                    <GearSixIcon />
                    <span>{t("settings")}</span>
                    <CaretUpDownIcon className="ml-auto shrink-0" />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent side="top" align="start">
                    <DropdownMenuItem render={<Link to="/settings" />}>
                      <GearSixIcon /> {t("settings")}
                    </DropdownMenuItem>
                    <ThemeMenu />
                  </DropdownMenuContent>
                </DropdownMenu>
              </SidebarMenuItem>
            </SidebarMenu>
          )}
          <p className="text-center text-muted-foreground text-xs">v{version}</p>
        </SidebarFooter>
      </Sidebar>
      <SidebarInset>
        <EntryEditorProvider projects={projects.data ?? []}>
          <ClientEditorProvider palette={palette.data ?? { colors: [], suggested: "" }}>
            <ProjectEditorProvider
              clients={choices.data ?? []}
              allowNoClient={caps.data?.canCreateProject ?? false}
              targets={targets.data ?? []}
              hoursPerDay={session.data?.hoursPerDay ?? 8}
            >
              <CommandMenuProvider>
                <div className="flex-1 [&>*:not(header)]:mx-auto [&>*:not(header)]:max-w-6xl">
                  <Outlet />
                </div>
                <StatusBar />
              </CommandMenuProvider>
            </ProjectEditorProvider>
          </ClientEditorProvider>
        </EntryEditorProvider>
      </SidebarInset>
      <Toaster />
    </SidebarProvider>
  );
}
