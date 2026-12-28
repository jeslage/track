import { useQuery } from "@tanstack/react-query";
import { useTranslations } from "use-intl";
import { EmptyState } from "@/components/empty-state";
import { MembersPanel } from "@/components/members-panel";
import { PageHeader } from "@/components/page-header";
import { api } from "@/lib/api";

/** The team: who is in, invitations, roles. Only for those who may invite (admins and the owner). */
export function MembersPage() {
  const t = useTranslations("members");
  const te = useTranslations("errors");
  const view = useQuery({ queryKey: ["members.list"], queryFn: () => api.members.list() });
  if (view.data === null || view.isError)
    return (
      <>
        <PageHeader title={t("metaTitle")} />
        <div className="p-6">
          <EmptyState title={te("team.needAccounts")} />
        </div>
      </>
    );
  if (!view.data) return <PageHeader title={t("metaTitle")} />;
  return (
    <>
      <PageHeader title={t("metaTitle")} />
      <MembersPanel {...view.data} canInviteAdmins={view.data.canManage} />
    </>
  );
}
