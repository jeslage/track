import { useTransition } from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { useAttempt } from "@/lib/attempt";
import { useRefresh } from "@/lib/use-notify";

/** Ends another device's login. It never sees the device's token, only its id; the server looks the token up. */
export function RevokeDeviceButton({ id, name }: { id: string; name: string }) {
  const t = useTranslations("settings.devices");
  const ta = useTranslations("actions");
  const refresh = useRefresh();
  const attempt = useAttempt();
  const [pending, start] = useTransition();
  return (
    <Button
      variant="outline"
      size="sm"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const result = await attempt(() => api.account.revokeDevice({ id }));
          if (result.ok) toast.success(ta("devices.loggedOut", { name }));
          else toast.error(result.error);
          refresh();
        })
      }
      aria-label={t("logOutDevice", { name })}
    >
      {t("logOut")}
    </Button>
  );
}
