import { notFound } from "next/navigation";
import { MemberAccess } from "@/components/member-access";
import { PageHeader } from "@/components/page-header";
import { accountsEnabled } from "@/lib/auth-mode";
import { getMemberAccessView } from "@/lib/members";
import { requireSession } from "@/lib/session";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** One person's access: their role on every client and project, edited together. For owners and admins. */
export default async function Page({ params }: { params: Promise<{ userId: string }> }) {
  if (!accountsEnabled()) notFound();
  const { userId } = await params;
  const { actor } = await requireSession(`/members/${userId}`);
  const view = getMemberAccessView(actor, decodeURIComponent(userId));
  if (!view) notFound();
  return (
    <>
      <PageHeader title={view.name} parents={[{ label: "Members", href: "/members" }]} />
      {/* A new key after every save, so the editor starts from what the server now holds. */}
      <MemberAccess key={JSON.stringify([view.clientRoles, view.projectRoles])} view={view} />
    </>
  );
}
