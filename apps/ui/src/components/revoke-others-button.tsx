import { useTransition } from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { useAttempt } from "@/lib/attempt";
import { useRefresh } from "@/lib/use-notify";

/** Ends every login but this browser's. Asks first, because it also ends the terminal logins. */
export function RevokeOthersButton({ count }: { count: number }) {
  const t = useTranslations("settings.devices");
  const tc = useTranslations("common");
  const ta = useTranslations("actions");
  const refresh = useRefresh();
  const attempt = useAttempt();
  const [pending, start] = useTransition();
  return (
    <AlertDialog>
      <AlertDialogTrigger render={<Button variant="outline" size="sm" disabled={pending} />}>
        {t("logOutOthers")}
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t("logOutOthersTitle", { count })}</AlertDialogTitle>
          <AlertDialogDescription>
            {t.rich("logOutOthersDescription", { code: (chunks) => <code>{chunks}</code> })}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{tc("cancel")}</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            onClick={() =>
              start(async () => {
                const result = await attempt(() => api.account.revokeOthers());
                if (result.ok) toast.success(ta("devices.loggedOutOthers", { count: result.data.count }));
                else toast.error(result.error);
                refresh();
              })
            }
          >
            {t("logOut")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
