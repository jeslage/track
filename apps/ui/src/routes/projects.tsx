import { BriefcaseIcon, ChartBarHorizontalIcon, HashIcon, UserIcon } from "@phosphor-icons/react";
import { useQuery } from "@tanstack/react-query";
import { getRouteApi, Link } from "@tanstack/react-router";
import { NO_CLIENT, projectListParams } from "@track/shared/schemas";
import { parseSort, type Sort, sortRows } from "@track/shared/sort";
import { useMemo } from "react";
import { useTranslations } from "use-intl";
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
import { api } from "@/lib/api";

const route = getRouteApi("/app/projects");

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

export function ProjectsPage() {
  const t = useTranslations("projects");
  const raw = route.useSearch();
  const projectsQuery = useQuery({ queryKey: ["projects.list"], queryFn: () => api.projects.list() });
  const runningQuery = useQuery({ queryKey: ["timers.running"], queryFn: () => api.timers.running() });
  const all = projectsQuery.data;
  const running = runningQuery.data?.[0];
  const caps = useQuery({ queryKey: ["capabilities.get"], queryFn: () => api.capabilities.get() });
  const canAdd = caps.data ? caps.data.canCreateProject || caps.data.createInClients.length > 0 : false;
  const sort = useMemo(() => parseSort(raw, ["key", "name", "client", "progress"], DEFAULT_SORT), [raw]);

  const view = useMemo(() => {
    if (!all) return null;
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
    return { clients, hasUnassigned, wanted, known, client, sorted };
  }, [all, raw, sort]);

  if (!view || !all) return <PageHeader title={t("list.title")} />;
  const { clients, hasUnassigned, wanted, known, client, sorted } = view;

  const rows = sorted.map((p) => ({
    id: p.id,
    className: p.archived ? "opacity-60" : undefined,
    cells: {
      key: (
        <Link to="/projects/$key" params={{ key: p.key }} className="hover:opacity-80">
          <ProjectKey value={p.key} color={p.color} />
        </Link>
      ),
      name: (
        <>
          <Link to="/projects/$key" params={{ key: p.key }} className="underline-offset-4 hover:underline">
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
        <ClientBadge
          name={p.client}
          color={p.color}
          to={p.clientSlug ? { to: "/clients/$slug", params: { slug: p.clientSlug } } : undefined}
        />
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
            <TableToolbar end={canAdd ? <AddProjectButton size="lg" /> : undefined} />
            <EmptyState title={t("list.emptyTitle")} description={t("list.emptyDescription")} />
          </div>
        ) : (
          <CellsTable
            tableId="projects"
            columns={columns(t)}
            rows={rows}
            sort={sort}
            defaultSort={DEFAULT_SORT}
            toolbarStart={
              clients.length > 0 || hasUnassigned ? (
                <ProjectClientFilter value={client} clients={clients} hasUnassigned={hasUnassigned} />
              ) : undefined
            }
            toolbarEnd={canAdd ? <AddProjectButton size="lg" /> : undefined}
          />
        )}
      </div>
    </>
  );
}
