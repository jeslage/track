import { useQuery } from "@tanstack/react-query";
import { getRouteApi } from "@tanstack/react-router";
import { useTranslations } from "use-intl";
import { EmptyState } from "@/components/empty-state";
import { MemberAccess } from "@/components/member-access";
import { PageHeader } from "@/components/page-header";
import { api } from "@/lib/api";

const route = getRouteApi("/app/members/$userId");

/** One person's access: their role on every client and project, edited together. For owners and admins. */
export function MemberDetailPage() {
  const t = useTranslations("members");
  const { userId } = route.useParams();
  const view = useQuery({ queryKey: ["members.access", userId], queryFn: () => api.members.access({ userId }) });
  const parents = [{ label: t("metaTitle"), to: "/members" }];
  if (view.data === null)
    return (
      <>
        <PageHeader title={t("memberMetaFallback")} parents={parents} />
        <div className="p-6">
          <EmptyState title={t("memberMetaFallback")} />
        </div>
      </>
    );
  if (!view.data) return <PageHeader title={t("memberMetaFallback")} parents={parents} />;
  const v = view.data;
  return (
    <>
      <PageHeader title={v.name} parents={parents} />
      {/* A new key after every save, so the editor starts from what the server now holds. */}
      <MemberAccess key={JSON.stringify([v.clientRoles, v.projectRoles])} view={v} />
    </>
  );
}
