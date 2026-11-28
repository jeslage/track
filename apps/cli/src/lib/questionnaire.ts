import { log, select, text } from "@clack/prompts";
import {
  addClient,
  assertCanCreateProject,
  can,
  canCreateProject,
  createProject,
  type Detected,
  getProject,
  linkPath,
  listClients,
  type ProjectWithClient,
  prettyName,
  projectLabel,
  resolveActor,
  suggestClientCode,
  suggestClientColor,
  toTilde,
  validateClientCode,
} from "@track/core";
import { clientDot, pickColor } from "./color";
import { guard, orFail } from "./ui";

const CUSTOM = "__custom__";
const NEW_CLIENT = "__new__";
const NO_CLIENT = "__none__";

export type SetupFlags = { name?: string; client?: string; tag?: string[]; yes?: boolean; noLink?: boolean };

/** First-run flow for a directory we don't know yet: name, client, tags, then link the directory. */
export async function setupProject(found: Detected, flags: SetupFlags = {}): Promise<ProjectWithClient> {
  const interactive = !flags.yes && process.stdin.isTTY;
  const first = found.candidates[0]!;

  // 1. name
  let name = flags.name;
  if (!name) {
    if (!interactive) name = prettyName(first.value);
    else {
      const picked = guard(
        await select({
          message: "Project name",
          options: [
            ...found.candidates.map((c) => ({
              value: c.value,
              label: prettyName(c.value),
              hint: `${c.source}: ${c.value}`,
            })),
            { value: CUSTOM, label: "Custom…" },
          ],
        }),
      );
      name =
        picked === CUSTOM
          ? guard(await text({ message: "Project name", validate: (v) => (v ? undefined : "Required.") }))
          : prettyName(picked);
    }
  }

  // 2./3. client
  let clientId: string | undefined;
  // Only what this person may create under: a project owner's device lists the clients they lead (no "no client").
  const me = resolveActor();
  const clients = listClients().filter((c) => canCreateProject(me, c.id));
  const mayHaveNoClient = canCreateProject(me, null);
  const mayAddClient = can(me, "client:manage");
  if (!flags.client && !clients.length && !mayHaveNoClient && !mayAddClient)
    orFail(() => assertCanCreateProject(me, null)); // says why: no right at all, or no client they lead yet
  if (flags.client) clientId = orFail(() => addClient(flags.client as string)).id;
  else if (interactive) {
    const picked = guard(
      await select({
        message: "Client",
        options: [
          ...clients.map((c) => ({ value: c.id, label: `${clientDot(c.color)} ${c.name}`, hint: c.code ?? undefined })),
          ...(mayAddClient ? [{ value: NEW_CLIENT, label: "Add new client…" }] : []),
          ...(mayHaveNoClient ? [{ value: NO_CLIENT, label: "No client", hint: "internal / personal" }] : []),
        ],
        initialValue: clients.length ? clients[0]!.id : mayHaveNoClient ? NO_CLIENT : NEW_CLIENT,
      }),
    );
    if (picked === NEW_CLIENT) {
      const clientName = guard(await text({ message: "Client name", validate: (v) => (v ? undefined : "Required.") }));
      const code = guard(
        await text({
          message: "Short code (project keys look like MA-1)",
          initialValue: suggestClientCode(clientName),
          validate: (v) => validateClientCode(v ?? ""),
        }),
      );
      const color = await pickColor(suggestClientColor());
      clientId = orFail(() => addClient(clientName, code, color)).id;
    } else if (picked !== NO_CLIENT) clientId = picked;
  }

  // 4. tags
  let tags = flags.tag ?? [];
  if (!flags.tag && interactive) {
    const raw = guard(await text({ message: "Default tags (comma separated, optional)", placeholder: "dev, meeting" }));
    tags = raw
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean);
  }

  // 5. create and link the directory
  const project = orFail(() => createProject({ name, slug: found.slug, clientId, tags }));
  const created = getProject(project.id)!;
  if (!flags.noLink) {
    linkPath(project.id, found.root);
    log.success(`Linked ${toTilde(found.root)} to ${projectLabel(created)}.`);
  }
  return created;
}
