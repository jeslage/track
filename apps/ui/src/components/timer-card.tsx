import { PlayIcon, StopIcon } from "@phosphor-icons/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { formatDuration } from "@track/core/pure";
import { useEffect, useState } from "react";
import { useLocale, useTranslations } from "use-intl";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { api } from "@/lib/api";

/** Elapsed time since `startedAt`, ticking every second. */
function useElapsed(startedAt: string | undefined) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!startedAt) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [startedAt]);
  return startedAt ? Math.max(0, now - new Date(startedAt).getTime()) : 0;
}

export function TimerCard() {
  const t = useTranslations("timer");
  const locale = useLocale();
  const queryClient = useQueryClient();
  const running = useQuery({ queryKey: ["timers.running"], queryFn: () => api.timers.running() });
  const recent = useQuery({ queryKey: ["projects.recent"], queryFn: () => api.projects.recent({ limit: 5 }) });
  const timer = running.data?.[0];
  const elapsed = useElapsed(timer?.startedAt);
  const refresh = () => queryClient.invalidateQueries();
  const stop = useMutation({ mutationFn: (id: string) => api.timer.stop({ id, at: "" }), onSuccess: refresh });
  const start = useMutation({
    mutationFn: (project: string) => api.timer.start({ project, description: "" }),
    onSuccess: refresh,
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>{timer ? `${timer.key} ${timer.project}` : t("card.idleTitle")}</CardTitle>
        <CardDescription>
          {timer ? (
            <span className="font-mono tabular-nums">{formatDuration(elapsed, locale)}</span>
          ) : (
            t("card.idleHint")
          )}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-wrap gap-2">
        {timer ? (
          <Button variant="outline" onClick={() => stop.mutate(timer.id)} disabled={stop.isPending}>
            <StopIcon /> {t("stop")}
          </Button>
        ) : (
          recent.data?.map((p) => (
            <Button key={p.key} variant="outline" onClick={() => start.mutate(p.key)} disabled={start.isPending}>
              <PlayIcon /> {p.key} {p.name}
            </Button>
          ))
        )}
      </CardContent>
    </Card>
  );
}
