import Link from "next/link";
import { ClientBadge } from "@/components/client-badge";
import { PageHeader } from "@/components/page-header";
import { ProjectKey } from "@/components/project-key";
import { ProjectPlayButton } from "@/components/project-play-button";
import { StopTimerButton } from "@/components/stop-timer-button";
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
      <div className="p-6">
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
                    {p.running && running ? (
                      <StopTimerButton
                        look="icon"
                        id={running.id}
                        forgotten={running.forgotten}
                        label={`${p.key} ${p.name}`}
                      />
                    ) : (
                      !p.archived && (
                        <ProjectPlayButton
                          projectKey={p.key}
                          label={`${p.key} ${p.name}`}
                          running={
                            running
                              ? { forgotten: running.forgotten, label: `${running.key} ${running.project}` }
                              : null
                          }
                        />
                      )
                    )}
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
