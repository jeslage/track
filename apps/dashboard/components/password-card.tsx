"use client";

import { EnvelopeSimpleIcon } from "@phosphor-icons/react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { emailPasswordLinkAction } from "@/lib/actions/account";

/**
 * Change your password: by a link mailed to your address, never from the signed-in session alone, so a hijacked
 * session can't change it. The link opens the reset page, where you choose the new password; doing so ends every login
 * of yours. Without mail on the server there is no way to verify, so the card says so.
 */
export function PasswordCard({ email, mailOn }: { email: string; mailOn: boolean }) {
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState<string | null>(null);

  async function send() {
    setError(null);
    setState("sending");
    const result = await emailPasswordLinkAction();
    if (!result.ok) {
      setError(result.error);
      return setState("idle");
    }
    setState("sent");
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Password</CardTitle>
        <CardDescription>
          {mailOn
            ? "To change it, we email a link to your address. You choose the new password there."
            : "Changing your password needs mail on this server, so it can be verified."}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {mailOn ? (
          <>
            <p className="text-muted-foreground text-sm">
              The link works once and for an hour. When you use it, you are signed out everywhere, this browser and
              every machine that ran <code>track login</code>, and sign in again with the new password.
            </p>
            {state === "sent" && (
              <p className="text-sm" role="status">
                A link is on its way to <strong>{email}</strong>. It can take a minute; if it doesn't arrive, check your
                spam folder, and you can ask again after two minutes.
              </p>
            )}
            <Button variant="outline" onClick={send} disabled={state === "sending"}>
              <EnvelopeSimpleIcon data-icon="inline-start" />
              {state === "sending" ? "Sending…" : state === "sent" ? "Send it again" : "Email me a link"}
            </Button>
            {error && <p className="text-destructive text-sm">{error}</p>}
          </>
        ) : (
          <p className="text-muted-foreground text-sm">
            Ask whoever runs this server to make you a reset link (<code>bun run server:reset-password</code> on the
            server).
          </p>
        )}
      </CardContent>
    </Card>
  );
}
