"use client";

import { PushPinIcon } from "@phosphor-icons/react";
import { useTranslations } from "next-intl";
import { useOptimistic, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { togglePinAction } from "@/lib/actions/pinned";

/** Pins or unpins a project on the dashboard. The icon flips at once and goes back if the server refuses. */
export function PinButton({
  projectId,
  pinned,
  size = "icon-lg",
  variant = "outline",
}: {
  projectId: string;
  pinned: boolean;
  size?: "icon" | "icon-lg" | "icon-sm";
  variant?: "outline" | "ghost";
}) {
  const t = useTranslations("projects.pin");
  const [pending, start] = useTransition();
  const [shown, setShown] = useOptimistic(pinned);

  return (
    <Button
      type="button"
      variant={variant}
      size={size}
      disabled={pending}
      aria-pressed={shown}
      aria-label={shown ? t("unpin") : t("pin")}
      title={shown ? t("unpin") : t("pin")}
      onClick={() =>
        start(async () => {
          setShown(!shown);
          const result = await togglePinAction({ projectId });
          if (result.ok) toast.success(result.data.message);
          else toast.error(result.error);
        })
      }
    >
      <PushPinIcon weight={shown ? "fill" : "regular"} />
    </Button>
  );
}
