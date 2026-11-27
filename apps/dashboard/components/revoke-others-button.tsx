"use client";

import { useRouter } from "next/navigation";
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
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <AlertDialog>
      <AlertDialogTrigger render={<Button variant="outline" size="sm" disabled={pending} />}>
        Log out all other devices
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            Log out {count === 1 ? "the other device" : `the ${count} other devices`}?
          </AlertDialogTitle>
          <AlertDialogDescription>
            Their sync stops at once, and each machine that ran <code>track login</code> has to log in again. This
            browser stays signed in.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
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
            Log out
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
