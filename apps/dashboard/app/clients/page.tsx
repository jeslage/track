import { Dot } from "@/components/dot";
import { PageHeader } from "@/components/page-header";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getClients } from "@/lib/data";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export default function Page() {
  const clients = getClients();
  return (
    <>
      <PageHeader title="Clients" />
      <div className="p-6">
        {clients.length === 0 ? (
          <p className="text-muted-foreground text-sm">No clients yet.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Code</TableHead>
                <TableHead className="text-right">Projects</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {clients.map((c) => (
                <TableRow key={c.id}>
                  <TableCell>
                    <Dot color={c.color} />
                    {c.name}
                  </TableCell>
                  <TableCell>{c.code ?? "–"}</TableCell>
                  <TableCell className="text-right">{c.projects}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </div>
    </>
  );
}
