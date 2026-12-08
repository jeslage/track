import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { MemberAccess } from "@/components/member-access";
import { PageHeader } from "@/components/page-header";
import { accountsEnabled } from "@/lib/auth-mode";
import { getMemberAccessView } from "@/lib/members";
import { decodeParam } from "@/lib/params";
import { requireSession } from "@/lib/session";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function generateMetadata({ params }: { params: Promise<{ userId: string }> }): Promise<Metadata> {
  const { actor } = await requireSession();
  const id = decodeParam((await params).userId);
  const view = accountsEnabled() && id !== null ? getMemberAccessView(actor, id) : undefined;
  return { title: view?.name ?? (await getTranslations("members"))("memberMetaFallback") };
}

/** One person's access: their role on every client and project, edited together. For owners and admins. */
export default async function Page({ params }: { params: Promise<{ userId: string }> }) {
  if (!accountsEnabled()) notFound();
  const t = await getTranslations("members");
  const { userId } = await params;
  const { actor } = await requireSession(`/members/${userId}`);
  const decoded = decodeParam(userId);
  if (decoded === null) notFound();
  const view = getMemberAccessView(actor, decoded);
  if (!view) notFound();
  return (
    <>
      <PageHeader title={view.name} parents={[{ label: t("metaTitle"), href: "/members" }]} />
      {/* A new key after every save, so the editor starts from what the server now holds. */}
      <MemberAccess key={JSON.stringify([view.clientRoles, view.projectRoles])} view={view} />
    </>
  );
}
