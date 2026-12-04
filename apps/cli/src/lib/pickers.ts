import { autocomplete, select } from "@clack/prompts";
import {
  clock,
  dayKey,
  durationMs,
  type EntryWithProject,
  entriesBetween,
  findClient,
  findProjectByName,
  formatDuration,
  getEntry,
  listClients,
  listProjects,
  localZone,
  type ProjectWithClient,
  projectLabel,
} from "@track/core";
import type { Client } from "@track/db";
import { clientDot } from "./color";
import { fail, guard, orFail } from "./ui";

export const projectHint = (p: ProjectWithClient) => [p.client?.name, p.slug].filter(Boolean).join(" · ") || undefined;

/** Project from an argument, else a type-to-filter picker. */
export async function pickProject(name?: string, message = "Which project?"): Promise<ProjectWithClient> {
  if (name)
    return (
      orFail(() => findProjectByName(name)) ??
      fail(
        `Unknown project '${name}'. Known: ${
          listProjects()
            .map((p) => p.name)
            .join(", ") || "none"
        }`,
      )
    );
  const projects = listProjects();
  if (!projects.length) fail("No projects yet. Run: track start (in a repo) or track project add");
  const id = guard(
    await autocomplete({
      message,
      placeholder: "Type to filter",
      options: projects.map((p) => ({ value: p.id, label: projectLabel(p), hint: projectHint(p) })),
    }),
  );
  return projects.find((p) => p.id === id)!;
}

/** Client from an argument, else a select. */
export async function pickClient(name?: string, message = "Which client?"): Promise<Client> {
  if (name)
    return (
      findClient(name) ??
      fail(
        `Unknown client '${name}'. Known: ${
          listClients()
            .map((c) => c.name)
            .join(", ") || "none"
        }`,
      )
    );
  const clients = listClients();
  if (!clients.length) fail("No clients yet. Add one with: track client add");
  if (clients.length === 1) return clients[0]!;
  const id = guard(
    await select({
      message,
      options: clients.map((c) => ({
        value: c.id,
        label: `${clientDot(c.color)} ${c.name}`,
        hint: c.code ?? undefined,
      })),
    }),
  );
  return clients.find((c) => c.id === id)!;
}

export const shortId = (id: string) => id.slice(0, 7);

/** Entry by (short) id, else a picker over the last 30 days. */
export async function pickEntry(idArg?: string, message = "Which entry?"): Promise<EntryWithProject> {
  if (idArg) return getEntry(idArg) ?? fail(`No entry with id '${idArg}'. See ids in: track log`);
  const now = new Date();
  const list = entriesBetween(new Date(now.getTime() - 30 * 864e5), new Date(now.getTime() + 864e5)).slice(0, 30);
  if (!list.length) fail("No entries in the last 30 days.");
  const id = guard(
    await select({
      message,
      options: list.map((e) => ({
        value: e.id,
        label: `${dayKey(localZone(), e.startedAt)} ${clock(e.startedAt)}–${e.endedAt ? clock(e.endedAt) : "now"}  ${formatDuration(durationMs(e, now))}`,
        hint: [projectLabel(e.project), e.description].filter(Boolean).join(" – "),
      })),
    }),
  );
  return list.find((e) => e.id === id)!;
}
