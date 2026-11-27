"use client";

import { SignOutIcon } from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { Button } from "@/components/ui/button";
import { signOut } from "@/lib/auth-client";

/** Ends this browser's login and goes to the login page. */
export function SignOutButton({ className, label = "Sign out" }: { className?: string; label?: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button
      variant="ghost"
      size="sm"
      className={className}
      disabled={pending}
      onClick={() =>
        start(async () => {
          await signOut();
          router.replace("/login");
          router.refresh();
        })
      }
    >
      <SignOutIcon />
      {label}
    </Button>
  );
}
