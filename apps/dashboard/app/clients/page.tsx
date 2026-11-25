import Link from "next/link";
import { AddClientButton, ClientActions } from "@/components/client-actions";
import { PageHeader } from "@/components/page-header";
import { ProjectKey } from "@/components/project-key";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { clientSlug, getClientTree } from "@/lib/data";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export default function Page() {
  const clients = getClientTree();

  return (
    <>
      <PageHeader title="Clients" />
      <div className="space-y-4 p-6">
        <div className="flex justify-between">
          <h1 className="flex items-center gap-3 text-xl font-semibold tracking-tight">Clients</h1>
          <AddClientButton />
        </div>
        {clients.length === 0 ? (
          <p className="text-muted-foreground text-sm">No clients yet.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-px">Key</TableHead>
                <TableHead>Name</TableHead>
                <TableHead className="w-px text-right">Projects</TableHead>
                <TableHead className="w-10" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {clients.map((c) => (
                <TableRow key={c.id ?? "none"}>
                  <TableCell>
                    {c.code ? (
                      <ProjectKey value={c.code} color={c.color} />
                    ) : (
                      <span className="text-muted-foreground">–</span>
                    )}
                  </TableCell>
                  <TableCell>
                    {c.id ? (
                      <Link href={`/clients/${clientSlug(c)}`} className="underline-offset-4 hover:underline">
                        {c.name}
                      </Link>
                    ) : (
                      c.name
                    )}
                  </TableCell>
                  <TableCell className="text-right">{c.projects.length}</TableCell>
                  <TableCell className="text-right">{c.id && <ClientActions client={{ ...c, id: c.id }} />}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </div>
    </>
  );
}
