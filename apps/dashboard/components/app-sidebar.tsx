"use client";

import {
  BuildingsIcon,
  FileTextIcon,
  FolderSimpleIcon,
  GearSixIcon,
  SquaresFourIcon,
  TimerIcon,
  UsersThreeIcon,
} from "@phosphor-icons/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { Logo } from "@/components/logo";
import { SignOutButton } from "@/components/sign-out-button";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar";

// The preset's sidebar-accent barely differs from the sidebar background, so hover uses the text colour at 10%,
// and the active item uses the theme's blue (sidebar-primary). Kept here, not in ui/sidebar.tsx, so `shadcn apply` can't undo it.
const ITEM =
  "hover:bg-sidebar-foreground/10 hover:text-sidebar-foreground active:bg-sidebar-foreground/15 " +
  "data-active:bg-sidebar-primary data-active:text-sidebar-primary-foreground " +
  "data-active:hover:bg-sidebar-primary data-active:hover:text-sidebar-primary-foreground data-active:active:bg-sidebar-primary";

const items = [
  { href: "/", label: "Dashboard", icon: SquaresFourIcon },
  { href: "/entries", label: "Time entries", icon: TimerIcon },
  { href: "/projects", label: "Projects", icon: FolderSimpleIcon },
  { href: "/clients", label: "Clients", icon: BuildingsIcon },
  { href: "/reports", label: "Reports", icon: FileTextIcon },
];

/** `children` is shown at the bottom (the start-timer button). */
export function AppSidebar({
  children,
  account,
  showMembers = false,
}: {
  children?: ReactNode;
  account?: { email: string };
  /** The signed-in person may invite people, so the Members page is theirs. */
  showMembers?: boolean;
}) {
  const pathname = usePathname();
  const nav = [...items, ...(showMembers ? [{ href: "/members", label: "Members", icon: UsersThreeIcon }] : [])];
  return (
    <Sidebar>
      <SidebarHeader className="px-5 py-3 font-bold text-lg border-b h-14 flex justify-center">
        <div className="flex items-center gap-2">
          <Logo className="size-5 shrink-0 text-primary" />
          track
        </div>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu>
              {nav.map(({ href, label, icon: Icon }) => (
                <SidebarMenuItem key={href}>
                  <SidebarMenuButton
                    render={<Link href={href} />}
                    isActive={href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`)}
                    className={ITEM}
                  >
                    <Icon />
                    <span>{label}</span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      {(children || account) && (
        <SidebarFooter className="gap-2 p-3">
          {children}
          {account && (
            <div className="space-y-1 border-t pt-2">
              <div className="truncate px-2 text-muted-foreground text-xs" title={account.email}>
                {account.email}
              </div>
              <SidebarMenu>
                <SidebarMenuItem>
                  <SidebarMenuButton
                    render={<Link href="/settings/account" />}
                    isActive={pathname === "/settings" || pathname.startsWith("/settings/")}
                    className={ITEM}
                  >
                    <GearSixIcon />
                    <span>Settings</span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              </SidebarMenu>
              <SignOutButton className="w-full justify-start" />
            </div>
          )}
        </SidebarFooter>
      )}
    </Sidebar>
  );
}
