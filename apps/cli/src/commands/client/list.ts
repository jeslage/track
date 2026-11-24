import { listClients, listProjects } from "@track/core";
import { defineCommand } from "citty";
import pc from "picocolors";
import { clientDot, paintClient } from "../../lib/color";
import { printTable } from "../../lib/ui";

export default defineCommand({
  meta: { name: "list", description: "List clients" },
  run() {
    const clients = listClients();
    if (!clients.length) return console.log(pc.dim("No clients. Add one with: track client add"));
    const projects = listProjects();
    printTable(
      ["Client", "Code", "Projects"],
      clients.map((c) => [
        `${clientDot(c.color)} ${c.name}`,
        paintClient(c.code ?? "", c.color),
        projects
          .filter((p) => p.clientId === c.id)
          .map((p) => p.name)
          .join(", "),
      ]),
    );
  },
});
