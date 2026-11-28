"use client";

import { TrashIcon } from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  assignClientAction,
  assignProjectAction,
  unassignClientAction,
  unassignProjectAction,
} from "@/lib/actions/members";
import type { TeamView } from "@/lib/members";

const ROLES = [
  { value: "member", label: "Member" },
  { value: "lead", label: "Lead" },
];

type Role = "member" | "lead";
type Result = { ok: boolean; error?: string; data?: { message: string } };

/** What differs between a project's team and a client's: the words and the two actions. */
type Kind = {
  noun: "project" | "client";
  description: string;
  assign: (id: string, userId: string, role: Role) => Promise<Result>;
  unassign: (id: string, userId: string) => Promise<Result>;
};

const PROJECT: Kind = {
  noun: "project",
  description:
    "Owners and admins reach every project. Everyone else needs to be on it, or on its client. A lead can add members; owners and admins make leads.",
  assign: (projectId, userId, role) => assignProjectAction({ projectId, userId, role }),
  unassign: (projectId, userId) => unassignProjectAction({ projectId, userId }),
};

const CLIENT: Kind = {
  noun: "client",
  description:
    "Members see and track on every project of this client, including new ones. A lead can also create projects for it and manage them.",
  assign: (clientId, userId, role) => assignClientAction({ clientId, userId, role }),
  unassign: (clientId, userId) => unassignClientAction({ clientId, userId }),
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
  const router = useRouter();
  const [pending, start] = useTransition();
  const [who, setWho] = useState("");
  const [role, setRole] = useState<Role>("member");
  // Whoever leads only this client adds members; making or changing a lead is for owners and admins.
  const roles = canMakeLeads ? ROLES : ROLES.filter((r) => r.value === "member");

  const run = (fn: () => Promise<Result>) =>
    start(async () => {
      const result = await fn();
      if (result.ok) toast.success(result.data?.message);
      else toast.error(result.error);
      router.refresh();
    });

  const choices = candidates.map((c) => ({ value: c.userId, label: c.name }));

  return (
    <Card>
      <CardHeader>
        <CardTitle>Team</CardTitle>
        <CardDescription>{kind.description}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {team.length === 0 ? (
          <p className="text-muted-foreground text-sm">Nobody is assigned yet.</p>
        ) : (
          <ul className="divide-y rounded-lg border">
            {team.map((t) => (
              <li key={t.userId} className="flex items-center gap-3 p-3">
                <span className="min-w-0 flex-1 truncate font-medium">{t.name}</span>
                <Select
                  items={ROLES}
                  value={t.role}
                  disabled={!canMakeLeads && t.role === "lead"}
                  onValueChange={(v) => v && v !== t.role && run(() => kind.assign(id, t.userId, v as Role))}
                >
                  <SelectTrigger className="w-32" aria-label={`Role of ${t.name} on this ${kind.noun}`}>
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
                  aria-label={`Take ${t.name} off the ${kind.noun}`}
                  disabled={pending || (!canMakeLeads && t.role === "lead")}
                  onClick={() => run(() => kind.unassign(id, t.userId))}
                >
                  <TrashIcon />
                </Button>
              </li>
            ))}
          </ul>
        )}
        {viaClient.length > 0 && (
          <div className="space-y-2">
            <p className="text-muted-foreground text-sm">Also here through the client (change them on the client):</p>
            <ul className="divide-y rounded-lg border">
              {viaClient.map((t) => (
                <li key={t.userId} className="flex items-center gap-3 p-3 text-sm">
                  <span className="min-w-0 flex-1 truncate font-medium">{t.name}</span>
                  <span className="text-muted-foreground">{t.role === "lead" ? "Lead" : "Member"} via client</span>
                </li>
              ))}
            </ul>
          </div>
        )}
        {choices.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <Select items={choices} value={who} onValueChange={(v) => setWho(v ?? "")}>
              <SelectTrigger className="w-52" aria-label="Person to add">
                <SelectValue placeholder="Add a person…" />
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
              <SelectTrigger className="w-32" aria-label={`Role on the ${kind.noun}`}>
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
                run(async () => {
                  const result = await kind.assign(id, who, role);
                  if (result.ok) setWho("");
                  return result;
                })
              }
            >
              Add
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
