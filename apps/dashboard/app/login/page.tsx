import { userCount } from "@track/auth";
import { mailEnabled } from "@track/mail";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { LoginForm } from "@/components/login-form";
import { accountsEnabled, authMode } from "@/lib/auth-mode";
import { safeNext } from "@/lib/next-path";
import { currentSession } from "@/lib/session";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("auth.login");
  return { title: t("metaTitle") };
}

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[]>> }) {
  if (!accountsEnabled()) redirect("/"); // no accounts, no login page
  const next = safeNext((await searchParams).next);
  if (await currentSession()) redirect(next);
  return (
    <main className="grid min-h-svh place-items-center p-4">
      <LoginForm
        mode={userCount() === 0 ? "setup" : "signin"}
        next={next}
        canReset={mailEnabled()}
        needsSetupCode={userCount() === 0 && authMode().setupCode !== undefined}
      />
    </main>
  );
}
