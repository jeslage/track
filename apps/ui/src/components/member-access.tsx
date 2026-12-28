import type { MemberAccessView } from "@track/api/commands/team";
import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { api } from "@/lib/api";
import { useAttempt } from "@/lib/attempt";
import { useRefresh } from "@/lib/use-notify";

type Role = "lead" | "member";
type Draft = Record<string, Role | null>;

/** `Select` can't hold an empty value, so "no access" travels as this. */
const NONE = "none";

const toRole = (v: string | null): Role | null => (v === "member" || v === "lead" ? v : null);

/**
 * One person's roles on every client and project, edited together and saved in one go. A client role covers all its
 * projects (shown as "via client"); a project is set on its own only while its client isn't. Nothing is sent until Save.
 */
export function MemberAccess({ view }: { view: MemberAccessView }) {
  const t = useTranslations("members.access");
  const ta = useTranslations("actions");
  const refresh = useRefresh();
  const attempt = useAttempt();
  const [pending, start] = useTransition();
  const [clients, setClients] = useState<Draft>(() => ({ ...view.clientRoles }));
  const [projects, setProjects] = useState<Draft>(() => ({ ...view.projectRoles }));
  const [query, setQuery] = useState("");

  // What differs from what the server holds; a project under a client that now covers it needs no row of its own.
  const change = useMemo(() => {
    const covered = (clientId: string | null) => clientId !== null && !!clients[clientId];
    const out = { clients: {} as Draft, projects: {} as Draft };
    for (const id of new Set([...Object.keys(view.clientRoles), ...Object.keys(clients)])) {
      const now = clients[id] ?? null;
      if (now !== (view.clientRoles[id] ?? null)) out.clients[id] = now;
    }
    for (const c of view.clients)
      for (const p of c.projects) {
        const now = projects[p.id] ?? null;
        const before = view.projectRoles[p.id] ?? null;
        if (now === before) continue;
        if (before === null && covered(c.id)) continue;
        out.projects[p.id] = now;
      }
    return out;
  }, [clients, projects, view]);
  const count = Object.keys(change.clients).length + Object.keys(change.projects).length;

  if (view.reachesEverything)
    return (
      <div className="max-w-3xl space-y-4 p-6">
        <Header view={view} />
        <p className="text-muted-foreground text-sm">
          {t("reachesEverything", { role: t(`rolesPlural.${view.role}`) })}
        </p>
      </div>
    );

  const q = query.trim().toLowerCase();
  const matches = (...texts: (string | null)[]) => texts.some((t) => t?.toLowerCase().includes(q));
  const shown = view.clients
    .map((c) => {
      const changed = c.id !== null && c.id in change.clients;
      const clientHit = !q || matches(c.name, c.code);
      const projectsShown = c.projects.filter(
        (p) => !q || clientHit || matches(p.key, p.name) || p.id in change.projects,
      );
      return { c, show: clientHit || changed || projectsShown.length > 0, projectsShown };
    })
    .filter((x) => x.show);

  const save = () =>
    start(async () => {
      const result = await attempt(() => api.members.setAssignments({ userId: view.userId, ...change }));
      if (result.ok) {
        const done = result.data;
        const parts = [
          done.added && ta("members.added", { count: done.added }),
          done.changed && ta("members.changed", { count: done.changed }),
          done.removed && ta("members.removedCount", { count: done.removed }),
        ].filter(Boolean);
        toast.success(
          ta("members.assignmentsDone", {
            name: done.name,
            summary: parts.length ? parts.join(", ") : ta("members.nothing"),
          }),
        );
      } else toast.error(result.error);
      refresh();
    });

  const reset = () => {
    setClients({ ...view.clientRoles });
    setProjects({ ...view.projectRoles });
  };

  return (
    <div className="max-w-3xl space-y-4 p-6">
      <Header view={view} />
      <Card>
        <CardHeader>
          <CardTitle>{t("title")}</CardTitle>
          <CardDescription>{t("description")}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <Input
              className="min-w-56 flex-1"
              placeholder={t("searchPlaceholder")}
              aria-label={t("searchLabel")}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <Button variant="ghost" disabled={count === 0 || pending} onClick={reset}>
              {t("discard")}
            </Button>
            <Button disabled={count === 0 || pending} onClick={save}>
              {count === 0 ? t("save") : t("saveChanges", { count })}
            </Button>
          </div>

          {shown.length === 0 && <p className="text-muted-foreground text-sm">{t("nothingMatches")}</p>}
          <ul className="divide-y rounded-lg border">
            {shown.map(({ c, projectsShown }) => {
              const clientRole = c.id ? (clients[c.id] ?? null) : null;
              return (
                <li key={c.id ?? "none"}>
                  <div className="flex items-center gap-3 bg-muted/40 p-3">
                    <span className="min-w-0 flex-1 truncate font-medium">
                      {c.name}
                      {c.code && <span className="text-muted-foreground ml-2 text-sm">{c.code}</span>}
                    </span>
                    {c.id ? (
                      <RoleSelect
                        label={t("roleOn", { name: c.name })}
                        value={clientRole}
                        onChange={(r) => c.id && setClients((d) => ({ ...d, [c.id as string]: r }))}
                      />
                    ) : (
                      <span className="text-muted-foreground text-sm">{t("setPerProject")}</span>
                    )}
                  </div>
                  <ul className="divide-y">
                    {projectsShown.map((p) => (
                      <li key={p.id} className="flex items-center gap-3 py-2 pr-3 pl-6">
                        <span className="min-w-0 flex-1 truncate text-sm">
                          <span className="text-muted-foreground mr-2 tabular-nums">{p.key}</span>
                          {p.name}
                          {p.archived && (
                            <Badge variant="outline" className="ml-2">
                              {t("archived")}
                            </Badge>
                          )}
                        </span>
                        {clientRole ? (
                          <span className="text-muted-foreground text-sm">
                            {projects[p.id]
                              ? t("viaClientOwn", { role: t(clientRole), own: t(projects[p.id] ?? "member") })
                              : t("viaClient", { role: t(clientRole) })}
                          </span>
                        ) : (
                          <RoleSelect
                            label={t("roleOn", { name: p.name })}
                            value={projects[p.id] ?? null}
                            onChange={(r) => setProjects((d) => ({ ...d, [p.id]: r }))}
                          />
                        )}
                      </li>
                    ))}
                  </ul>
                </li>
              );
            })}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}

function Header({ view }: { view: MemberAccessView }) {
  const tr = useTranslations("members");
  return (
    <div>
      <h1 className="text-2xl font-semibold tracking-tight">{view.name}</h1>
      <p className="text-muted-foreground text-sm">
        {view.email} · {tr(`roles.${view.role}`)}
      </p>
    </div>
  );
}

function RoleSelect({
  value,
  onChange,
  label,
}: {
  value: Role | null;
  onChange: (role: Role | null) => void;
  label: string;
}) {
  const t = useTranslations("members.access");
  const items = [
    { value: NONE, label: t("noAccess") },
    { value: "member", label: t("member") },
    { value: "lead", label: t("lead") },
  ];
  return (
    <Select items={items} value={value ?? NONE} onValueChange={(v) => onChange(toRole(v))}>
      <SelectTrigger className="w-36" aria-label={label}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {items.map((i) => (
          <SelectItem key={i.value} value={i.value}>
            {i.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
