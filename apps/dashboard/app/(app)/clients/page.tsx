import { BriefcaseIcon, HashIcon, UserIcon } from "@phosphor-icons/react/dist/ssr";
import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { AddClientButton, ClientActions } from "@/components/client-actions";
import { CellsTable, type ColumnSpec } from "@/components/data-table/cells-table";
import { TableToolbar } from "@/components/data-table/toolbar";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { ProjectKey } from "@/components/project-key";
import { readColumnVisibility } from "@/lib/column-visibility";
import { clientSlug, getCapabilities, getClientTree } from "@/lib/data";
import { firstValues } from "@/lib/schemas";
import { requireSession } from "@/lib/session";
import { parseSort, type Sort, sortRows } from "@/lib/sort";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("clients");
  return { title: t("metaTitle") };
}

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

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[]>> }) {
  const { actor } = await requireSession();
  const t = await getTranslations("clients");
  const clients = getClientTree(actor);
  const can = getCapabilities(actor);
  const sort = parseSort(firstValues(await searchParams), ["key", "name", "projects"], DEFAULT_SORT);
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
        <Link href={`/clients/${clientSlug(c)}`} className="underline-offset-4 hover:underline">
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
            <TableToolbar end={can.canManageClients ? <AddClientButton size="lg" /> : undefined} />
            <EmptyState title={t("list.emptyTitle")} description={t("list.emptyDescription")} />
          </div>
        ) : (
          <CellsTable
            tableId="clients"
            initialVisibility={await readColumnVisibility("clients")}
            columns={columns(t)}
            rows={rows}
            sort={sort}
            defaultSort={DEFAULT_SORT}
            toolbarEnd={can.canManageClients ? <AddClientButton size="lg" /> : undefined}
          />
        )}
      </div>
    </>
  );
}
