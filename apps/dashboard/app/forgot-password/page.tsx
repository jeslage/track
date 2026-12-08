import { mailEnabled } from "@track/mail";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ForgotPasswordCard } from "@/components/forgot-password-form";
import { accountsEnabled } from "@/lib/auth-mode";
import { currentSession } from "@/lib/session";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("auth.forgot");
  return { title: t("metaTitle") };
}

/** Ask for a reset link. Only where the server can send mail; otherwise there is nothing to ask for. */
export default async function Page() {
  if (!accountsEnabled() || !mailEnabled()) redirect("/login");
  if (await currentSession()) redirect("/");
  return (
    <main className="grid min-h-svh place-items-center p-4">
      <ForgotPasswordCard />
    </main>
  );
}
