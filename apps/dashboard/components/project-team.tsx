"use client";

import { TrashIcon } from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { assignProjectAction, unassignProjectAction } from "@/lib/actions/members";
import type { TeamView } from "@/lib/members";

const ROLES = [
  { value: "member", label: "Member" },
  { value: "lead", label: "Lead" },
];

/**
 * Who works on a project. A lead edits it and sees everyone's time on it; a member tracks on it. Owners and admins
 * reach every project without being listed. Shown to those who may assign people to this project.
 */
export function ProjectTeam({ projectId, team, candidates }: { projectId: string } & TeamView) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [who, setWho] = useState("");
  const [role, setRole] = useState<"member" | "lead">("member");

  const run = (fn: () => Promise<{ ok: boolean; error?: string; data?: { message: string } }>) =>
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
        <CardDescription>Owners and admins reach every project. Everyone else needs to be on it.</CardDescription>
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
                  onValueChange={(v) =>
                    v &&
                    v !== t.role &&
                    run(() => assignProjectAction({ projectId, userId: t.userId, role: v as "member" | "lead" }))
                  }
                >
                  <SelectTrigger className="w-32" aria-label={`Role of ${t.name} on this project`}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {ROLES.map((r) => (
                      <SelectItem key={r.value} value={r.value}>
                        {r.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Take ${t.name} off the project`}
                  disabled={pending}
                  onClick={() => run(() => unassignProjectAction({ projectId, userId: t.userId }))}
                >
                  <TrashIcon />
                </Button>
              </li>
            ))}
          </ul>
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
            <Select items={ROLES} value={role} onValueChange={(v) => v && setRole(v as "member" | "lead")}>
              <SelectTrigger className="w-32" aria-label="Role on the project">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ROLES.map((r) => (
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
                  const result = await assignProjectAction({ projectId, userId: who, role });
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
