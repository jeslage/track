"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { revokeDeviceAction } from "@/lib/actions/devices";

/** Ends another device's login. It never sees the device's token, only its id; the server looks the token up. */
export function RevokeDeviceButton({ id, name }: { id: string; name: string }) {
  const t = useTranslations("settings.devices");
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button
      variant="outline"
      size="sm"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const result = await revokeDeviceAction({ id });
          if (result.ok) toast.success(result.data.message);
          else toast.error(result.error);
          router.refresh();
        })
      }
      aria-label={t("logOutDevice", { name })}
    >
      {t("logOut")}
    </Button>
  );
}
