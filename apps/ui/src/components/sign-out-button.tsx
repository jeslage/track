import { SignOutIcon } from "@phosphor-icons/react";
import { signOut } from "@track/shared/auth-client";
import { useState } from "react";
import { useTranslations } from "use-intl";
import { Button } from "@/components/ui/button";

/** Ends this browser's login and goes to the sign-in page. */
export function SignOutButton() {
  const t = useTranslations("common");
  const [pending, setPending] = useState(false);
  return (
    <Button
      variant="ghost"
      size="sm"
      disabled={pending}
      onClick={async () => {
        setPending(true);
        await signOut();
        window.location.assign("/login");
      }}
    >
      <SignOutIcon />
      {t("signOut")}
    </Button>
  );
}
