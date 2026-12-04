import { clientSummary, listProjects, pathsOf, projectKey, projectsByRecency, toTilde } from "@track/core";
import { defineCommand } from "citty";
import pc from "picocolors";
import { paintClient } from "../../lib/color";
import { printTable } from "../../lib/ui";

export default defineCommand({
  meta: { name: "list", description: "List projects with their client and linked directories" },
  args: {
    all: { type: "boolean", description: "Include archived projects" },
    json: { type: "boolean", description: "Machine-readable, most recently tracked first" },
  },
  run({ args }) {
    if (args.json)
      return console.log(
        JSON.stringify(
          projectsByRecency(args.all).map((p) => ({
            key: projectKey(p),
            name: p.name,
            client: clientSummary(p),
            archived: !!p.archived,
            plannedMinutes: p.plannedMinutes,
            rateCents: p.rateCents,
            currency: p.client?.currency ?? null,
            billable: p.billable,
            properties: p.properties,
            notes: p.notes,
          })),
        ),
      );
    const projects = listProjects(args.all);
    if (!projects.length)
      return console.log(pc.dim("No projects. Run `track start` in a repo or `track project add`."));
    printTable(
      ["Key", "Project", "Client", "Origin", "Directories"],
      projects.map((p) => [
        pc.bold(projectKey(p)),
        p.archived ? pc.dim(`${p.name} (archived)`) : p.name,
        p.client ? paintClient(p.client.name, p.client.color) : "",
        p.slug ?? "",
        pathsOf(p.id).map(toTilde).join(", "),
      ]),
    );
  },
});
