"use client";

import {
  BuildingsIcon,
  CaretUpDownIcon,
  DevicesIcon,
  FileTextIcon,
  FolderSimpleIcon,
  GearSixIcon,
  SignOutIcon,
  SlidersIcon,
  SquaresFourIcon,
  TimerIcon,
  UserIcon,
  UsersThreeIcon,
} from "@phosphor-icons/react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { Logo } from "@/components/logo";
import { useSignOut } from "@/components/sign-out-button";
import { ThemeMenu } from "@/components/theme-toggle";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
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
  { href: "/", key: "dashboard", icon: SquaresFourIcon },
  { href: "/entries", key: "entries", icon: TimerIcon },
  { href: "/projects", key: "projects", icon: FolderSimpleIcon },
  { href: "/clients", key: "clients", icon: BuildingsIcon },
  { href: "/reports", key: "reports", icon: FileTextIcon },
];

function initials(name: string | null, email: string) {
  const words = (name ?? "").trim().split(/\s+/).filter(Boolean);
  const letters = words.length > 1 ? words[0][0] + words[words.length - 1][0] : (words[0] ?? email).slice(0, 2);
  return letters.toUpperCase();
}

/** The signed-in person: an avatar that opens their account links and sign out. */
function AccountMenu({ account }: { account: { email: string; name: string | null } }) {
  const t = useTranslations("nav");
  const router = useRouter();
  const { pending, run } = useSignOut();
  return (
    <SidebarMenu className="border-t pt-2">
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger render={<SidebarMenuButton size="lg" className={ITEM} disabled={pending} />}>
            <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary font-medium text-primary-foreground text-xs">
              {initials(account.name, account.email)}
            </span>
            <span className="grid min-w-0 flex-1 text-left leading-tight">
              {account.name && <span className="truncate font-medium text-sm">{account.name}</span>}
              <span className="truncate text-muted-foreground text-xs">{account.email}</span>
            </span>
            <CaretUpDownIcon className="ml-auto shrink-0" />
          </DropdownMenuTrigger>
          <DropdownMenuContent side="top" align="start" className="min-w-56">
            <DropdownMenuGroup>
              <DropdownMenuLabel className="truncate">{account.email}</DropdownMenuLabel>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => router.push("/settings/account")}>
              <UserIcon /> {t("account")}
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => router.push("/settings/preferences")}>
              <SlidersIcon /> {t("preferences")}
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => router.push("/settings/devices")}>
              <DevicesIcon /> {t("devices")}
            </DropdownMenuItem>
            <ThemeMenu />
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={run}>
              <SignOutIcon /> {t("signOut")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}

/** `children` is shown at the bottom (the start-timer button). */
export function AppSidebar({
  children,
  account,
  showMembers = false,
  title = "track",
  version,
}: {
  children?: ReactNode;
  account?: { email: string; name: string | null };
  /** The signed-in person may invite people, so the Members page is theirs. */
  showMembers?: boolean;
  /** The name next to the logo (`TRACK_SIDEBAR_TITLE`). */
  title?: string;
  /** The running release, shown under the account menu. */
  version?: string;
}) {
  const t = useTranslations("nav");
  const pathname = usePathname();
  const router = useRouter();
  const nav = [...items, ...(showMembers ? [{ href: "/members", key: "members", icon: UsersThreeIcon }] : [])];
  return (
    <Sidebar>
      <SidebarHeader className="px-5 py-3 font-bold text-lg border-b h-14 flex justify-center">
        <div className="flex items-center gap-2">
          <Logo className="size-5 shrink-0 text-primary" />
          {title}
        </div>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu>
              {nav.map(({ href, key, icon: Icon }) => (
                <SidebarMenuItem key={href}>
                  <SidebarMenuButton
                    render={<Link href={href} />}
                    isActive={href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`)}
                    className={ITEM}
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
        {children}
        {account ? (
          <AccountMenu account={account} />
        ) : (
          // Without accounts there is no person to show, only the machine's preferences.
          <SidebarMenu className="border-t pt-2">
            <SidebarMenuItem>
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={<SidebarMenuButton isActive={pathname.startsWith("/settings")} className={ITEM} />}
                >
                  <GearSixIcon />
                  <span>{t("settings")}</span>
                  <CaretUpDownIcon className="ml-auto shrink-0" />
                </DropdownMenuTrigger>
                <DropdownMenuContent side="top" align="start" className="min-w-56">
                  <DropdownMenuItem onClick={() => router.push("/settings/preferences")}>
                    <SlidersIcon /> {t("preferences")}
                  </DropdownMenuItem>
                  <ThemeMenu />
                </DropdownMenuContent>
              </DropdownMenu>
            </SidebarMenuItem>
          </SidebarMenu>
        )}
        {version && <p className="text-center text-muted-foreground text-xs">v{version}</p>}
      </SidebarFooter>
    </Sidebar>
  );
}
