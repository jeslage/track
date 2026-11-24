import { AddClientButton, ClientActions } from "@/components/client-actions";
import { ClientBadge } from "@/components/client-badge";
import { PageHeader } from "@/components/page-header";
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
                <TableHead>Name</TableHead>
                <TableHead>Code</TableHead>
                <TableHead className="text-right">Projects</TableHead>
                <TableHead className="w-10" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {clients.map((c) => (
                <TableRow key={c.id ?? "none"}>
                  <TableCell>
                    <ClientBadge name={c.name} color={c.color} href={c.id ? `/clients/${clientSlug(c)}` : null} />
                  </TableCell>
                  <TableCell>{c.code ?? "–"}</TableCell>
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
