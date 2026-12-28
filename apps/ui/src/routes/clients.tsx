import { BriefcaseIcon, HashIcon, UserIcon } from "@phosphor-icons/react";
import { useQuery } from "@tanstack/react-query";
import { getRouteApi, Link } from "@tanstack/react-router";
import { parseSort, type Sort, sortRows } from "@track/shared/sort";
import { useTranslations } from "use-intl";
import { AddClientButton, ClientActions } from "@/components/client-actions";
import { CellsTable, type ColumnSpec } from "@/components/data-table/cells-table";
import { TableToolbar } from "@/components/data-table/toolbar";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { ProjectKey } from "@/components/project-key";
import { api } from "@/lib/api";

const route = getRouteApi("/app/clients");

const DEFAULT_SORT: Sort = { id: "name", dir: "asc" };

const columns = (t: (key: string) => string): ColumnSpec[] => [
  { id: "key", label: t("list.columns.key"), icon: <HashIcon />, sortable: true, className: "w-px" },
  { id: "name", label: t("list.columns.name"), icon: <UserIcon />, sortable: true, hideable: false },
  {
    id: "projects",
    label: t("list.columns.projects"),
    icon: <BriefcaseIcon />,
    sortable: true,
    className: "w-px text-right",
  },
  { id: "actions", label: t("list.columns.actions"), hideable: false, hideHeader: true, className: "w-10 text-right" },
];

export function ClientsPage() {
  const t = useTranslations("clients");
  const raw = route.useSearch();
  const tree = useQuery({ queryKey: ["clients.tree"], queryFn: () => api.clients.tree() });
  const caps = useQuery({ queryKey: ["capabilities.get"], queryFn: () => api.capabilities.get() });
  const canManage = caps.data?.canManageClients ?? false;
  const sort = parseSort(raw, ["key", "name", "projects"], DEFAULT_SORT);
  const clients = tree.data;
  if (!clients) return <PageHeader title={t("list.title")} />;

  // "No client" (no id) always stays last.
  const real = sortRows(
    clients.filter((c) => c.id),
    { key: (c) => c.code, name: (c) => c.name, projects: (c) => c.projects.length },
    sort,
  );
  const sorted = [...real, ...clients.filter((c) => !c.id)];

  const rows = sorted.map((c) => ({
    id: c.id ?? "none",
    cells: {
      key: c.code ? <ProjectKey value={c.code} color={c.color} /> : <span className="text-muted-foreground">–</span>,
      name: c.id ? (
        <Link to="/clients/$slug" params={{ slug: c.code ?? c.id }} className="underline-offset-4 hover:underline">
          {c.name}
        </Link>
      ) : (
        c.name
      ),
      projects: c.projects.length,
      actions: c.id && c.canManage && <ClientActions client={{ ...c, id: c.id }} />,
    },
  }));

  return (
    <>
      <PageHeader title={t("list.title")} />
      <div className="space-y-4 p-6">
        <h1 className="text-lg font-semibold">{t("list.title")}</h1>
        {clients.length === 0 ? (
          <div className="space-y-4">
            <TableToolbar end={canManage ? <AddClientButton size="lg" /> : undefined} />
            <EmptyState title={t("list.emptyTitle")} description={t("list.emptyDescription")} />
          </div>
        ) : (
          <CellsTable
            tableId="clients"
            columns={columns(t)}
            rows={rows}
            sort={sort}
            defaultSort={DEFAULT_SORT}
            toolbarEnd={canManage ? <AddClientButton size="lg" /> : undefined}
          />
        )}
      </div>
    </>
  );
}
