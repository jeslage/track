import { TrashIcon } from "@phosphor-icons/react";
import type { TeamView } from "@track/api/commands/team";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { api } from "@/lib/api";
import { useAttempt } from "@/lib/attempt";
import { useRefresh } from "@/lib/use-notify";

type Role = "member" | "lead";

/** What differs between a project's team and a client's: the words and the two calls. */
type Kind = {
  noun: "project" | "client";
  assign: (id: string, userId: string, role: Role) => Promise<unknown>;
  unassign: (id: string, userId: string) => Promise<unknown>;
};

const PROJECT: Kind = {
  noun: "project",
  assign: (projectId, userId, role) => api.members.assignProject({ projectId, userId, role }),
  unassign: (projectId, userId) => api.members.unassignProject({ projectId, userId }),
};

const CLIENT: Kind = {
  noun: "client",
  assign: (clientId, userId, role) => api.members.assignClient({ clientId, userId, role }),
  unassign: (clientId, userId) => api.members.unassignClient({ clientId, userId }),
};

/** Who works on a project. A lead edits it and sees everyone's time on it; a member tracks on it. */
export function ProjectTeam(props: { projectId: string } & TeamView) {
  const { projectId, ...view } = props;
  return <TeamCard kind={PROJECT} id={projectId} {...view} />;
}

/** Who works for a client, on all its projects. Shown to those who may assign people to it. */
export function ClientTeam(props: { clientId: string } & TeamView) {
  const { clientId, ...view } = props;
  return <TeamCard kind={CLIENT} id={clientId} {...view} />;
}

function TeamCard({
  kind,
  id,
  team,
  candidates,
  viaClient = [],
  canMakeLeads = true,
}: { kind: Kind; id: string } & TeamView) {
  const tr = useTranslations("members.team");
  const ROLES = [
    { value: "member", label: tr("member") },
    { value: "lead", label: tr("lead") },
  ];
  const refresh = useRefresh();
  const attempt = useAttempt();
  const [pending, start] = useTransition();
  const [who, setWho] = useState("");
  const [role, setRole] = useState<Role>("member");
  // Whoever leads only this client adds members; making or changing a lead is for owners and admins.
  const roles = canMakeLeads ? ROLES : ROLES.filter((r) => r.value === "member");

  const ta = useTranslations("actions");
  const Noun = kind.noun === "project" ? "Project" : "Client";
  // Resolves to whether it worked, so the add row can clear itself.
  const run = (fn: () => Promise<unknown>, message: string) =>
    new Promise<boolean>((resolve) =>
      start(async () => {
        const result = await attempt(fn);
        if (result.ok) toast.success(message);
        else toast.error(result.error);
        refresh();
        resolve(result.ok);
      }),
    );
  const nameOf = (userId: string) =>
    [...team, ...candidates].find((p) => p.userId === userId)?.name ?? ta("members.thatPerson");

  const choices = candidates.map((c) => ({ value: c.userId, label: c.name }));

  return (
    <Card>
      <CardHeader>
        <CardTitle>{tr("title")}</CardTitle>
        <CardDescription>{tr(kind.noun === "project" ? "projectDescription" : "clientDescription")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {team.length === 0 ? (
          <p className="text-muted-foreground text-sm">{tr("nobody")}</p>
        ) : (
          <ul className="divide-y rounded-lg border">
            {team.map((t) => (
              <li key={t.userId} className="flex items-center gap-3 p-3">
                <span className="min-w-0 flex-1 truncate font-medium">{t.name}</span>
                <Select
                  items={ROLES}
                  value={t.role}
                  disabled={!canMakeLeads && t.role === "lead"}
                  onValueChange={(v) =>
                    v &&
                    v !== t.role &&
                    run(
                      () => kind.assign(id, t.userId, v as Role),
                      ta(`members.${kind.noun}${v === "lead" ? "Lead" : "Member"}`, { name: t.name }),
                    )
                  }
                >
                  <SelectTrigger
                    className="w-32"
                    aria-label={tr(kind.noun === "project" ? "roleOnThisProject" : "roleOnThisClient", {
                      name: t.name,
                    })}
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {roles.map((r) => (
                      <SelectItem key={r.value} value={r.value}>
                        {r.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={tr(kind.noun === "project" ? "takeOffProject" : "takeOffClient", { name: t.name })}
                  disabled={pending || (!canMakeLeads && t.role === "lead")}
                  onClick={() =>
                    run(
                      () => kind.unassign(id, t.userId),
                      ta(`members.off${Noun}${t.role === "lead" ? "Lead" : ""}`, { name: t.name }),
                    )
                  }
                >
                  <TrashIcon />
                </Button>
              </li>
            ))}
          </ul>
        )}
        {viaClient.length > 0 && (
          <div className="space-y-2">
            <p className="text-muted-foreground text-sm">{tr("alsoViaClient")}</p>
            <ul className="divide-y rounded-lg border">
              {viaClient.map((t) => (
                <li key={t.userId} className="flex items-center gap-3 p-3 text-sm">
                  <span className="min-w-0 flex-1 truncate font-medium">{t.name}</span>
                  <span className="text-muted-foreground">{tr("viaClient", { role: tr(t.role) })}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
        {choices.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <Select items={choices} value={who} onValueChange={(v) => setWho(v ?? "")}>
              <SelectTrigger className="w-52" aria-label={tr("personToAdd")}>
                <SelectValue placeholder={tr("addPlaceholder")} />
              </SelectTrigger>
              <SelectContent>
                {choices.map((c) => (
                  <SelectItem key={c.value} value={c.value}>
                    {c.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select items={roles} value={role} onValueChange={(v) => v && setRole(v as Role)}>
              <SelectTrigger
                className="w-32"
                aria-label={tr(kind.noun === "project" ? "roleOnProject" : "roleOnClient")}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {roles.map((r) => (
                  <SelectItem key={r.value} value={r.value}>
                    {r.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button
              disabled={!who || pending}
              onClick={() =>
                run(
                  () => kind.assign(id, who, role),
                  ta(`members.${kind.noun}${role === "lead" ? "Lead" : "Member"}`, { name: nameOf(who) }),
                ).then((ok) => ok && setWho(""))
              }
            >
              {tr("add")}
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
