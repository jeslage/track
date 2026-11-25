import Link from "next/link";
import { ClientBadge } from "@/components/client-badge";
import { PageHeader } from "@/components/page-header";
import { AddProjectButton } from "@/components/project-actions";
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
                <TableHead className="w-px">Key</TableHead>
                <TableHead>Name</TableHead>
                <TableHead className="w-px">Client</TableHead>
                <TableHead className="w-px">Tags</TableHead>
                <TableHead className="w-px text-right">Entries</TableHead>
                <TableHead className="w-10" />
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
                    <Link href={`/projects/${p.key}`} className="underline-offset-4 hover:underline">
                      {p.name}
                    </Link>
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
                    <ProjectTimerButton size="icon-sm" project={p} running={running} archived={p.archived} />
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
