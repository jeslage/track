import { useMutation, useQuery } from "@tanstack/react-query";
import { ApiError } from "@track/shared/api-error";
import { intlTag } from "@track/shared/locales";
import { useState } from "react";
import { toast } from "sonner";
import { useLocale, useTranslations } from "use-intl";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api } from "@/lib/api";
import { errorText } from "@/lib/error-text";
import { useSession } from "@/lib/session";
import { useRefresh } from "@/lib/use-notify";

type Step =
  | { name: "idle" }
  | { name: "address" }
  | { name: "code"; userCode: string; uri: string; insecure: boolean }
  | { name: "token"; url: string }
  | { name: "upload"; count: number; host: string; token?: string; url?: string };

/** Connecting this computer to a track server and syncing with it: the device login, a shared token, sync now, log out. */
export function SyncCard() {
  const t = useTranslations("settings.sync");
  const te = useTranslations("errors");
  const locale = useLocale();
  const zone = useSession().data?.zone ?? "UTC";
  const refresh = useRefresh();
  const status = useQuery({ queryKey: ["sync.status"], queryFn: () => api.sync.status() });
  const [step, setStep] = useState<Step>({ name: "idle" });
  const [url, setUrl] = useState("");
  const [token, setToken] = useState("");
  const [error, setError] = useState<string | null>(null);

  const fail = (e: unknown) => {
    const message = e instanceof ApiError ? errorText(te, e) : String(e);
    setError(message);
    toast.error(message);
  };
  const connected = (r: { host: string; label: string }) => {
    toast.success(t("connected", { host: r.host, label: r.label }));
    setStep({ name: "idle" });
    setToken("");
    refresh();
  };
  /** The first sync would upload what this computer holds: ask before it does. */
  const needsConfirm = (e: unknown, ctx: { token?: string; url?: string }) => {
    if (e instanceof ApiError && e.code === "sync.uploadConfirm") {
      setStep({ name: "upload", count: Number(e.params?.count ?? 0), host: String(e.params?.host ?? ""), ...ctx });
      return true;
    }
    return false;
  };

  const finish = useMutation({
    mutationFn: (uploadExisting: boolean) => api.sync.loginFinish({ uploadExisting }),
    onSuccess: connected,
    onError: (e) => {
      if (needsConfirm(e, {})) return;
      setStep({ name: "idle" });
      fail(e);
    },
  });
  const start = useMutation({
    mutationFn: () => api.sync.loginStart({ url }),
    onSuccess: (code) => {
      setStep({ name: "code", userCode: code.userCode, uri: code.verificationUri, insecure: code.insecure });
      finish.mutate(false);
    },
    onError: (e) => {
      if (e instanceof ApiError && e.code === "sync.needsToken") setStep({ name: "token", url });
      else fail(e);
    },
  });
  const withToken = useMutation({
    mutationFn: (uploadExisting: boolean) => api.sync.loginToken({ url, token, uploadExisting }),
    onSuccess: connected,
    onError: (e) => {
      if (!needsConfirm(e, { token, url })) fail(e);
    },
  });
  const run = useMutation({
    mutationFn: () => api.sync.run(),
    onSuccess: (s) => {
      const up = s.pushed.accepted + s.pushed.rewritten + s.catalog.clients + s.catalog.projects;
      toast.success(up + s.pulled.applied ? t("synced", { up, down: s.pulled.applied }) : t("upToDate"));
      refresh();
    },
    onError: (e) => {
      fail(e);
      refresh();
    },
  });
  const out = useMutation({
    mutationFn: (reset: boolean) => api.sync.logout({ reset }),
    onSuccess: () => {
      toast.success(t("loggedOut"));
      refresh();
    },
    onError: fail,
  });

  const s = status.data;
  const when = s?.lastSyncedAt
    ? new Date(s.lastSyncedAt).toLocaleString(intlTag(locale), {
        timeZone: zone,
        dateStyle: "medium",
        timeStyle: "short",
      })
    : null;
  const cancel = () => {
    setStep({ name: "idle" });
    setError(null);
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("title")}</CardTitle>
        <CardDescription>{t("description")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {s?.loggedIn ? (
          <div className="space-y-3">
            <p className="text-sm">{t("loggedIn", { host: new URL(s.url ?? "http://localhost").host })}</p>
            <p className="text-muted-foreground text-sm">
              {when ? t("lastSynced", { when }) : t("neverSynced")}
              {s.pending > 0 && ` · ${t("pending", { count: s.pending })}`}
            </p>
            {s.authFailed && <p className="text-destructive text-sm">{t("authFailed")}</p>}
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => run.mutate()} disabled={run.isPending}>
                {run.isPending ? t("syncing") : t("syncNow")}
              </Button>
              <Button variant="outline" onClick={() => out.mutate(false)} disabled={out.isPending}>
                {t("logout")}
              </Button>
              <Button variant="ghost" onClick={() => out.mutate(true)} disabled={out.isPending}>
                {t("logoutReset")}
              </Button>
            </div>
          </div>
        ) : step.name === "idle" ? (
          <div className="space-y-3">
            <p className="text-muted-foreground text-sm">{t("notLoggedIn")}</p>
            <Button onClick={() => setStep({ name: "address" })}>{t("connect")}</Button>
          </div>
        ) : step.name === "address" ? (
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              setError(null);
              start.mutate();
            }}
          >
            <Label htmlFor="sync-url">{t("address")}</Label>
            <Input
              id="sync-url"
              value={url}
              placeholder={t("addressPlaceholder")}
              onChange={(e) => setUrl(e.target.value)}
              autoFocus
            />
            <div className="flex gap-2">
              <Button type="submit" disabled={!url.trim() || start.isPending}>
                {t("continue")}
              </Button>
              <Button type="button" variant="ghost" onClick={cancel}>
                {t("cancel")}
              </Button>
            </div>
          </form>
        ) : step.name === "code" ? (
          <div className="space-y-3">
            <p className="font-medium">{t("codeTitle")}</p>
            <p className="text-muted-foreground text-sm">{t("codeHint", { uri: step.uri })}</p>
            <p className="font-mono text-2xl tracking-widest">{step.userCode}</p>
            {step.insecure && <p className="text-destructive text-sm">{t("insecure")}</p>}
            <p className="text-muted-foreground text-sm">{t("waiting")}</p>
          </div>
        ) : step.name === "token" ? (
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              setError(null);
              withToken.mutate(false);
            }}
          >
            <p className="font-medium">{t("tokenTitle")}</p>
            <p className="text-muted-foreground text-sm">{t("tokenHint")}</p>
            <Label htmlFor="sync-token">{t("token")}</Label>
            <Input id="sync-token" type="password" value={token} onChange={(e) => setToken(e.target.value)} autoFocus />
            <div className="flex gap-2">
              <Button type="submit" disabled={!token.trim() || withToken.isPending}>
                {t("connectToken")}
              </Button>
              <Button type="button" variant="ghost" onClick={cancel}>
                {t("cancel")}
              </Button>
            </div>
          </form>
        ) : (
          <div className="space-y-3">
            <p className="font-medium">{t("uploadTitle")}</p>
            <p className="text-muted-foreground text-sm">{t("uploadBody", { count: step.count, host: step.host })}</p>
            <div className="flex gap-2">
              <Button
                onClick={() => (step.token ? withToken.mutate(true) : finish.mutate(true))}
                disabled={finish.isPending || withToken.isPending}
              >
                {t("upload")}
              </Button>
              <Button variant="ghost" onClick={cancel}>
                {t("cancel")}
              </Button>
            </div>
          </div>
        )}
        {error && <p className="text-destructive text-sm">{error}</p>}
      </CardContent>
    </Card>
  );
}
