import { formatDuration } from "@track/core";
import Link from "next/link";
import { ClientBadge } from "@/components/client-badge";
import { PageHeader } from "@/components/page-header";
import { AddProjectButton, ProjectActions } from "@/components/project-actions";
import { ProjectKey } from "@/components/project-key";
import { ProjectTimerButton } from "@/components/project-timer-button";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getProjects, getRunningTimers } from "@/lib/data";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export default function Page() {
  const projects = getProjects();
  const [running] = getRunningTimers();
  return (
    <>
      <PageHeader title="Projects" />
      <div className="space-y-4 p-6">
        <div className="flex justify-between">
          <h1 className="flex items-center gap-3 text-xl font-semibold tracking-tight">Projects</h1>
          <AddProjectButton />
        </div>

        {projects.length === 0 ? (
          <p className="text-muted-foreground text-sm">No projects yet.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Key</TableHead>
                <TableHead>Name</TableHead>
                <TableHead>Client</TableHead>
                <TableHead>Tags</TableHead>
                <TableHead className="text-right">Entries</TableHead>
                <TableHead className="w-20" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {projects.map((p) => (
                <TableRow key={p.id} className={p.archived ? "opacity-60" : undefined}>
                  <TableCell className="font-mono">
                    <Link href={`/projects/${p.key}`} className="hover:opacity-80">
                      <ProjectKey value={p.key} color={p.color} />
                    </Link>
                  </TableCell>
                  <TableCell>
                    {p.name}
                    {p.archived && (
                      <Badge variant="secondary" className="ml-2">
                        archived
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell>
                    {p.client ? (
                      <ClientBadge name={p.client} color={p.color} href={p.clientSlug && `/clients/${p.clientSlug}`} />
                    ) : (
                      "–"
                    )}
                  </TableCell>
                  <TableCell className="space-x-1">
                    {p.tags.map((tag) => (
                      <Badge key={tag} variant="outline">
                        {tag}
                      </Badge>
                    ))}
                  </TableCell>
                  <TableCell className="text-right">{p.entries}</TableCell>
                  <TableCell className="text-right">
                    <div className="flex items-center justify-end gap-1">
                      <ProjectActions project={{ ...p, tracked: formatDuration(p.totalMs) }} />

                      <ProjectTimerButton size="icon-sm" project={p} running={running} archived={p.archived} />
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </div>
    </>
  );
}
