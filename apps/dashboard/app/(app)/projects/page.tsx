import { BriefcaseIcon, ChartBarHorizontalIcon, HashIcon, UserIcon } from "@phosphor-icons/react/dist/ssr";
import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { TrackedOfPlanned } from "@/components/budget-usage";
import { ClientBadge } from "@/components/client-badge";
import { CellsTable, type ColumnSpec } from "@/components/data-table/cells-table";
import { TableToolbar } from "@/components/data-table/toolbar";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { AddProjectButton } from "@/components/project-actions";
import { ProjectClientFilter } from "@/components/project-client-filter";
import { ProjectKey } from "@/components/project-key";
import { ProjectTimerButton } from "@/components/project-timer-button";
import { Badge } from "@/components/ui/badge";
import { readColumnVisibility } from "@/lib/column-visibility";
import { getCapabilities, getProjects, getRunningTimers } from "@/lib/data";
import { firstValues, NO_CLIENT, projectListParams } from "@/lib/schemas";
import { requireSession } from "@/lib/session";
import { parseSort, type Sort, sortRows } from "@/lib/sort";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("projects");
  return { title: t("metaTitle") };
}

const DEFAULT_SORT: Sort = { id: "name", dir: "asc" };

const columns = (t: (key: string) => string): ColumnSpec[] => [
  { id: "key", label: t("list.columns.key"), icon: <HashIcon />, sortable: true, className: "w-px font-mono" },
  { id: "name", label: t("list.columns.name"), icon: <BriefcaseIcon />, sortable: true, hideable: false },
  { id: "client", label: t("list.columns.client"), icon: <UserIcon />, sortable: true, className: "w-px" },
  {
    id: "progress",
    label: t("list.columns.progress"),
    icon: <ChartBarHorizontalIcon />,
    sortable: true,
    className: "w-px text-right",
  },
  { id: "timer", label: t("list.columns.timer"), hideable: false, hideHeader: true, className: "w-10 text-right" },
];

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[]>> }) {
  const { actor } = await requireSession();
  const t = await getTranslations("projects");
  const all = getProjects(actor);
  const can = getCapabilities(actor);
  const [running] = getRunningTimers(actor);
  const raw = firstValues(await searchParams);
  const sort = parseSort(raw, ["key", "name", "client", "progress"], DEFAULT_SORT);

  // Only clients that have projects are offered; a client in the URL that isn't one of them is ignored and said so.
  const clients = [
    ...new Map(
      all
        .filter((p) => p.clientSlug)
        .map((p) => [
          p.clientSlug as string,
          { slug: p.clientSlug as string, name: p.client as string, color: p.color },
        ]),
    ).values(),
  ].sort((a, b) => a.name.localeCompare(b.name));
  const hasUnassigned = all.some((p) => !p.clientSlug);
  const wanted = projectListParams.parse({ client: raw.client }).client;
  const known = wanted === NO_CLIENT ? hasUnassigned : clients.some((c) => c.slug === wanted);
  const client = known ? wanted : "";
  const projects = client ? all.filter((p) => (client === NO_CLIENT ? !p.clientSlug : p.clientSlug === client)) : all;
  const sorted = sortRows(
    projects,
    { key: (p) => p.key, name: (p) => p.name, client: (p) => p.client, progress: (p) => p.usedShare },
    sort,
  );

  const rows = sorted.map((p) => ({
    id: p.id,
    className: p.archived ? "opacity-60" : undefined,
    cells: {
      key: (
        <Link href={`/projects/${p.key}`} className="hover:opacity-80">
          <ProjectKey value={p.key} color={p.color} />
        </Link>
      ),
      name: (
        <>
          <Link href={`/projects/${p.key}`} className="underline-offset-4 hover:underline">
            {p.name}
          </Link>
          {p.archived && (
            <Badge variant="secondary" className="ml-2">
              {t("list.archived")}
            </Badge>
          )}
        </>
      ),
      client: p.client ? (
        <ClientBadge name={p.client} color={p.color} href={p.clientSlug && `/clients/${p.clientSlug}`} />
      ) : (
        "–"
      ),
      progress: <TrackedOfPlanned trackedMs={p.totalMs} plannedMinutes={p.plannedMinutes} share={p.usedShare} />,
      timer: <ProjectTimerButton size="icon-sm" project={p} running={running} archived={p.archived} />,
    },
  }));

  return (
    <>
      <PageHeader title={t("list.title")} />
      <div className="space-y-4 p-6">
        <h1 className="text-lg font-semibold">{t("list.title")}</h1>
        {wanted && !known && <p className="text-destructive text-sm">{t("list.ignoredClient", { client: wanted })}</p>}
        {all.length === 0 ? (
          <div className="space-y-4">
            <TableToolbar
              end={can.canCreateProject || can.createInClients.length > 0 ? <AddProjectButton size="lg" /> : undefined}
            />
            <EmptyState title={t("list.emptyTitle")} description={t("list.emptyDescription")} />
          </div>
        ) : (
          <CellsTable
            tableId="projects"
            initialVisibility={await readColumnVisibility("projects")}
            columns={columns(t)}
            rows={rows}
            sort={sort}
            defaultSort={DEFAULT_SORT}
            toolbarStart={
              clients.length > 0 || hasUnassigned ? (
                <ProjectClientFilter value={client} clients={clients} hasUnassigned={hasUnassigned} />
              ) : undefined
            }
            toolbarEnd={
              can.canCreateProject || can.createInClients.length > 0 ? <AddProjectButton size="lg" /> : undefined
            }
          />
        )}
      </div>
    </>
  );
}
