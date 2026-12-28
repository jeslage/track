import { CheckCircleIcon, EnvelopeSimpleIcon, WarningCircleIcon } from "@phosphor-icons/react";
import { useState } from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { api } from "@/lib/api";
import { useAttempt } from "@/lib/attempt";

/**
 * Change your password: by a link mailed to your address, never from the signed-in session alone, so a hijacked
 * session can't change it. The link opens the reset page, where you choose the new password; doing so ends every login
 * of yours. Without mail on the server there is no way to verify, so the card says so.
 */
export function PasswordCard({ email, mailOn }: { email: string; mailOn: boolean }) {
  const t = useTranslations("settings.password");
  const attempt = useAttempt();
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState<string | null>(null);

  async function send() {
    setError(null);
    setState("sending");

    const result = await attempt(() => api.account.emailPasswordLink());

    if (!result.ok) {
      setError(result.error);
      toast.error(result.error);
      return setState("idle");
    }
    setState("sent");
    toast.success(t("toast", { email }));
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("title")}</CardTitle>
        <CardDescription>{mailOn ? t("descriptionMail") : t("descriptionNoMail")}</CardDescription>
      </CardHeader>

      <CardContent className="space-y-3">
        {mailOn ? (
          <>
            <p className="text-muted-foreground text-sm">
              {t.rich("info", { code: (chunks) => <code>{chunks}</code> })}
            </p>
            <Button variant="outline" onClick={send} disabled={state === "sending"}>
              <EnvelopeSimpleIcon data-icon="inline-start" />
              {state === "sending" ? t("sending") : state === "sent" ? t("sendAgain") : t("emailMe")}
            </Button>
            {state === "sent" && (
              <Alert role="status">
                <CheckCircleIcon />
                <AlertTitle>{t("sentTitle")}</AlertTitle>
                <AlertDescription>
                  {t.rich("sentDescription", { email, strong: (chunks) => <strong>{chunks}</strong> })}
                </AlertDescription>
              </Alert>
            )}
            {error && (
              <Alert variant="destructive">
                <WarningCircleIcon />
                <AlertTitle>{t("failedTitle")}</AlertTitle>
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}
          </>
        ) : (
          <p className="text-muted-foreground text-sm">
            {t.rich("noMail", { code: (chunks) => <code>{chunks}</code> })}
          </p>
        )}
      </CardContent>
    </Card>
  );
}
