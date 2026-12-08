import { mailEnabled } from "@track/mail";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ResetPasswordCard } from "@/components/reset-password-form";
import { accountsEnabled } from "@/lib/auth-mode";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
// The address carries a one-time token: no Referer header may take it anywhere.
export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("auth.reset");
  return { title: t("metaTitle"), referrer: "no-referrer", robots: { index: false } };
}

/** Where a reset link lands. Works whether or not this server sends mail (an owner can be given a link by hand). */
export default function Page() {
  if (!accountsEnabled()) redirect("/");
  return (
    <main className="grid min-h-svh place-items-center p-4">
      <ResetPasswordCard canRequestNew={mailEnabled()} />
    </main>
  );
}
