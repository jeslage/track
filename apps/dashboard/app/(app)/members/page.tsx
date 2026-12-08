import { can } from "@track/core";
import { mailEnabled } from "@track/mail";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { MembersPanel } from "@/components/members-panel";
import { PageHeader } from "@/components/page-header";
import { accountsEnabled } from "@/lib/auth-mode";
import { getMembersView } from "@/lib/members";
import { requireSession } from "@/lib/session";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("members");
  return { title: t("metaTitle") };
}

/** The team: who is in, invitations, roles. Only for those who may invite (admins and the owner). */
export default async function Page() {
  if (!accountsEnabled()) notFound();
  const t = await getTranslations("members");
  const { actor } = await requireSession("/members");
  const view = getMembersView(actor);
  if (!view) notFound();
  return (
    <>
      <PageHeader title={t("metaTitle")} />
      <MembersPanel
        {...view}
        canManage={can(actor, "member:manage")}
        canInviteAdmins={can(actor, "member:manage")}
        canAssign={can(actor, "project:assign")}
        mailOn={mailEnabled()}
      />
    </>
  );
}
