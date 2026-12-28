import { formatDuration } from "@track/core/pure";
import { intlTag } from "@track/shared/locales";
import { useLocale, useTranslations } from "use-intl";

type Stopped = { label: string; durationMs: number; discarded: boolean };

/** The words for what a timer command did, from the `actions` messages (the commands return data only). */
export function useTimerMessages() {
  const t = useTranslations("actions");
  const tag = intlTag(useLocale());
  const stopped = (s: Stopped) =>
    t(s.discarded ? "timer.discarded" : "timer.stopped", { label: s.label, length: formatDuration(s.durationMs, tag) });
  return {
    tracking: (project: string) => t("timer.tracking", { project }),
    stopped,
    switched: (r: { project: string; stopped: Stopped | null }) =>
      r.stopped
        ? t("timer.switched", { was: stopped(r.stopped), project: r.project })
        : t("timer.tracking", { project: r.project }),
  };
}
