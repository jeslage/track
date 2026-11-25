"use client";

import {
  Buildings,
  FileText,
  FolderSimple,
  SquaresFour,
  Timer,
} from "@phosphor-icons/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { Logo } from "@/components/logo";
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
  { href: "/", label: "Dashboard", icon: SquaresFour },
  { href: "/timers", label: "Timers", icon: Timer },
  { href: "/projects", label: "Projects", icon: FolderSimple },
  { href: "/clients", label: "Clients", icon: Buildings },
  { href: "/reports", label: "Reports", icon: FileText },
];

/** `children` is shown at the bottom (the start-timer button). */
export function AppSidebar({ children }: { children?: ReactNode }) {
  const pathname = usePathname();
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
              {items.map(({ href, label, icon: Icon }) => (
                <SidebarMenuItem key={href}>
                  <SidebarMenuButton
                    render={<Link href={href} />}
                    isActive={
                      href === "/"
                        ? pathname === "/"
                        : pathname === href || pathname.startsWith(`${href}/`)
                    }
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
      {children && <SidebarFooter className="p-3">{children}</SidebarFooter>}
    </Sidebar>
  );
}
