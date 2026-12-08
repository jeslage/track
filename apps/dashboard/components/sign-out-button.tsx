"use client";

import { SignOutIcon } from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useTransition } from "react";
import { Button } from "@/components/ui/button";
import { signOut } from "@/lib/auth-client";

/** Ends this browser's login and goes to the login page. */
export function useSignOut() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const run = () =>
    start(async () => {
      await signOut();
      router.replace("/login");
      router.refresh();
    });
  return { pending, run };
}

export function SignOutButton({ className, label }: { className?: string; label?: string }) {
  const t = useTranslations("common");
  const { pending, run } = useSignOut();
  return (
    <Button variant="ghost" size="sm" className={className} disabled={pending} onClick={run}>
      <SignOutIcon />
      {label ?? t("signOut")}
    </Button>
  );
}
