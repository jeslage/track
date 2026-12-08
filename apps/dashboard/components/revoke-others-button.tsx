"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useTransition } from "react";
import { toast } from "sonner";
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
import { revokeOtherDevicesAction } from "@/lib/actions/devices";

/** Ends every login but this browser's. Asks first, because it also ends the terminal logins. */
export function RevokeOthersButton({ count }: { count: number }) {
  const t = useTranslations("settings.devices");
  const tc = useTranslations("common");
  const router = useRouter();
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
                const result = await revokeOtherDevicesAction();
                if (result.ok) toast.success(result.data.message);
                else toast.error(result.error);
                router.refresh();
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
