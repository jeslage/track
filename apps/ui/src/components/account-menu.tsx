import { CaretUpDownIcon, GearSixIcon, SignOutIcon } from "@phosphor-icons/react";
import { Link } from "@tanstack/react-router";
import { signOut } from "@track/shared/auth-client";
import { useState } from "react";
import { useTranslations } from "use-intl";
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
import { SidebarMenu, SidebarMenuButton, SidebarMenuItem } from "@/components/ui/sidebar";

const initials = (name: string, email: string) => {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const letters =
    words.length > 1 ? `${words[0]?.[0]}${words[words.length - 1]?.[0]}` : (words[0] ?? email).slice(0, 2);
  return letters.toUpperCase();
};

/** The signed-in person on the web: an avatar that opens settings, the theme and sign out (the web's Settings menu). */
export function AccountMenu({ account, className }: { account: { name: string; email: string }; className?: string }) {
  const t = useTranslations("nav");
  const [pending, setPending] = useState(false);
  async function leave() {
    setPending(true);
    await signOut();
    window.location.assign("/login");
  }
  return (
    <SidebarMenu className="border-t pt-2">
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger render={<SidebarMenuButton size="lg" className={className} disabled={pending} />}>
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
            <DropdownMenuItem render={<Link to="/settings" />}>
              <GearSixIcon /> {t("settings")}
            </DropdownMenuItem>
            <ThemeMenu />
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={leave}>
              <SignOutIcon /> {t("signOut")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}
