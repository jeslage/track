import { PushPinIcon } from "@phosphor-icons/react";
import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { useErrorToast, useRefresh } from "@/lib/use-notify";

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
  const ta = useTranslations("actions");
  const refresh = useRefresh();
  const failed = useErrorToast();
  // The icon flips at once and goes back if the call is refused.
  const [shown, setShown] = useState(pinned);
  const toggle = useMutation({
    mutationFn: () => api.pins.toggle({ projectId }),
    onSuccess: (r) => {
      setShown(r.pinned);
      toast.success(ta(r.pinned ? "pinned.pinned" : "pinned.unpinned"));
      refresh();
    },
    onError: (e) => {
      setShown(pinned);
      failed(e);
    },
  });
  const pending = toggle.isPending;

  return (
    <Button
      type="button"
      variant={variant}
      size={size}
      disabled={pending}
      aria-pressed={shown}
      aria-label={shown ? t("unpin") : t("pin")}
      title={shown ? t("unpin") : t("pin")}
      onClick={() => {
        setShown(!shown);
        toggle.mutate();
      }}
    >
      <PushPinIcon weight={shown ? "fill" : "regular"} />
    </Button>
  );
}
