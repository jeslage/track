import {
  type Actor,
  billableAmount,
  CLIENT_COLORS,
  can,
  canCreateProject,
  clientColorHex,
  durationMs,
  effectiveRate,
  entriesBetween,
  isForgotten,
  isScoped,
  listClients,
  listProjects,
  type Property,
  plannedUsage,
  projectKey,
  runningEntry,
  suggestClientColor,
  userNames,
  type Zone,
} from "@track/core";
import {
  addDays,
  addMonths,
  type Bucket,
  bucketTotals,
  overlapMs,
  parseDate,
  startOfDay,
  startOfWeek,
} from "@track/shared/buckets";
import { ENTRY_DEFAULT_SORT, sortEntries } from "@track/shared/entry-sort";
import { type Page, paginate, paginateDays } from "@track/shared/paginate";
import type { Period } from "@track/shared/period";
import type { Sort } from "@track/shared/sort";
import { entryDay } from "@track/shared/timeline";
import { type DailyTotal, dailyTotals, daySchedule, type Schedule } from "@track/shared/widget-stats";

export type RunningTimer = {
  id: string;
  key: string;
  project: string;
  client: string | null;
  clientSlug: string | null;
  /** Hex of the client's color. */
  clientColor: string | null;
  description: string | null;
  startedAt: string;
  elapsedMs: number;
  forgotten: boolean;
};

/** What the signed-in person may do, for showing or hiding buttons (the server checks again on every action). */
export type Capabilities = {
  userId: string | null;
  canTrack: boolean;
  /** The organization-wide right: under any client, or none. Otherwise see `createInClients`. */
  canCreateProject: boolean;
  /** Clients the person leads and may create projects under (a lead's reach). */
  createInClients: string[];
  canManageClients: boolean;
  canInvite: boolean;
  canManageMembers: boolean;
  /** Sees other people's time (an admin, or leads of some project). */
  seesTeam: boolean;
};

export const getCapabilities = (actor: Actor): Capabilities => ({
  userId: actor.userId,
  canTrack: can(actor, "entry:track"),
  canCreateProject: can(actor, "project:create"),
  createInClients: [...actor.ledClients].filter((id) => canCreateProject(actor, id)),
  canManageClients: can(actor, "client:manage"),
  canInvite: can(actor, "member:invite"),
  canManageMembers: can(actor, "member:manage"),
  seesTeam: can(actor, "entry:read-all") || actor.led.size > 0,
});

/** Your own running timer. */
export function getRunningTimers(actor: Actor): RunningTimer[] {
  const entry = runningEntry(actor);
  if (!entry) return [];
  const now = new Date();
  return [
    {
      id: entry.id,
      key: projectKey(entry.project),
      project: entry.project.name,
      client: entry.project.client?.name ?? null,
      clientSlug: entry.project.client ? clientSlug(entry.project.client) : null,
      clientColor: clientColorHex(entry.project.client?.color) ?? null,
      description: entry.description,
      startedAt: entry.startedAt,
      elapsedMs: durationMs(entry, now),
      forgotten: isForgotten(entry, now),
    },
  ];
}

export type DayTotal = {
  label: string;
  ms: number;
  today: boolean;
  /** Per-client share of `ms`, in the order of `PeriodStats.clients` (only on the dashboard stats). */
  clientMs?: number[];
};

export type PeriodStats = {
  /** Tracked time today; 0 when the period doesn't contain today. */
  todayMs: number;
  totalMs: number;
  /** Tracked time per day of the period; `today` marks the current day. */
  days: (DayTotal & { clientMs: number[] })[];
  /** Tracked time per project in the period, largest first. */
  projects: { key: string; name: string; ms: number; color: string | null }[];
  /** Tracked time per client in the period, largest first; projects without a client are grouped as "No client". */
  clients: { name: string; ms: number; color: string | null }[];
  /** Tracked time per weekday (Mon first) and local hour of day, summed over the period. */
};

/**
 * Your own tracked time in a period. Entries are clipped at midnight (and at the period edges); running ones count up
 * to now.
 */
export function getPeriodStats(period: Period, actor: Actor, now = new Date()): PeriodStats {
  // Entries are selected by start time, so look back a day to catch ones that began before the period and run into it.
  const entries = entriesBetween(addDays(period.zone, period.from, -1), period.to, actor, { mine: true });
  const whole: Bucket = { start: period.from, end: period.to };

  const spans = entries.map((e) => ({ startedAt: e.startedAt, endedAt: e.endedAt }));
  const perDay = bucketTotals(spans, period.days, now);
  const days = period.days.map((d, i) => ({ label: d.label, ms: perDay[i], today: d.today, clientMs: [] as number[] }));

  const byProject = new Map<string, PeriodStats["projects"][number]>();
  const byClient = new Map<string, PeriodStats["clients"][number] & { key: string }>();
  for (const e of entries) {
    const ms = overlapMs(e, whole, now);
    if (ms === 0) continue;
    const row = byProject.get(e.projectId) ?? {
      key: projectKey(e.project),
      name: e.project.name,
      ms: 0,
      color: clientColorHex(e.project.client?.color) ?? null,
    };
    row.ms += ms;
    byProject.set(e.projectId, row);

    const clientKey = e.project.clientId ?? "";
    const clientRow = byClient.get(clientKey) ?? {
      key: clientKey,
      name: e.project.client?.name ?? "No client",
      ms: 0,
      color: row.color,
    };
    clientRow.ms += ms;
    byClient.set(clientKey, clientRow);
  }

  // Per-day time for each client, in the same (largest first) order as `clients`.
  const clients = [...byClient.values()].sort((a, b) => b.ms - a.ms);
  for (const c of clients) {
    const spans = entries
      .filter((e) => (e.project.clientId ?? "") === c.key)
      .map((e) => ({ startedAt: e.startedAt, endedAt: e.endedAt }));
    const perClientDay = bucketTotals(spans, period.days, now);
    for (let i = 0; i < days.length; i++) days[i].clientMs.push(perClientDay[i]);
  }

  return {
    todayMs: days.find((d) => d.today)?.ms ?? 0,
    totalMs: days.reduce((sum, d) => sum + d.ms, 0),
    days,
    projects: [...byProject.values()].sort((a, b) => b.ms - a.ms),
    clients: clients.map(({ name, ms, color }) => ({ name, ms, color })),
  };
}

export type TimerEntry = {
  id: string;
  projectId: string;
  clientId: string | null;
  key: string;
  project: string;
  client: string | null;
  /** URL segment of the client page (`/clients/<slug>`). */
  clientSlug: string | null;
  /** Hex of the client's color. */
  clientColor: string | null;
  description: string | null;
  startedAt: string;
  endedAt: string | null;
  durationMs: number;
  running: boolean;
  /** Your own entry (the only kind you can change). */
  own: boolean;
  /** Whose it is, when it isn't yours. */
  person: string | null;
  /** Whether its project is billed (entries inherit it). */
  billable: boolean;
  /** The hourly rate that applies, null when there is none or this person may not see it (`entry:read-all`). */
  rate: { cents: number; currency: string } | null;
};

const toTimerEntry = (
  e: ReturnType<typeof entriesBetween>[number],
  now: Date,
  actor: Actor,
  names: Map<string, string>,
): TimerEntry => ({
  id: e.id,
  projectId: e.projectId,
  clientId: e.project.clientId,
  key: projectKey(e.project),
  project: e.project.name,
  client: e.project.client?.name ?? null,
  clientSlug: e.project.client ? clientSlug(e.project.client) : null,
  clientColor: clientColorHex(e.project.client?.color) ?? null,
  description: e.description,
  startedAt: e.startedAt,
  endedAt: e.endedAt,
  durationMs: durationMs(e, now),
  running: e.endedAt === null,
  own: !isScoped(actor) || e.userId === actor.userId,
  person: isScoped(actor) && e.userId !== actor.userId ? (names.get(e.userId ?? "") ?? "Someone") : null,
  billable: e.project.billable,
  rate: can(actor, "entry:read-all", { projectId: e.projectId }) ? effectiveRate(e.project, e.project.client) : null,
});

/**
 * Entries that started in `[from, to)`, newest first (includes the running one): the ones the actor may read, which
 * for a lead or an admin includes other people's. Defaults to every entry ever.
 */
export function getEntries(
  actor: Actor,
  range: { from?: Date; to?: Date } = {},
  now = new Date(),
  options: { mine?: boolean } = {},
): TimerEntry[] {
  const from = range.from ?? new Date(0);
  const to = range.to ?? new Date(now.getTime() + 86_400_000);
  const rows = entriesBetween(from, to, actor, options);
  const names = isScoped(actor)
    ? userNames(rows.map((e) => e.userId).filter((id): id is string => id !== null && id !== actor.userId))
    : new Map<string, string>();
  return rows.map((e) => toTimerEntry(e, now, actor, names));
}

export type ProjectNode = {
  id: string;
  key: string;
  name: string;
  /** Hex of the client's color. */
  color: string | null;
  archived: boolean;
  /** Planned budget in minutes, null when none. */
  plannedMinutes: number | null;
  /** Share of the budget used (1 = 100%, may exceed it), null without a budget. */
  usedShare: number | null;
  /** The project's own hourly rate in cents (null: the client's applies), only for those who see the team's time. */
  rateCents: number | null;
  billable: boolean;
  /** Free key/value pairs (ticket numbers, links, ...). */
  properties: Property[];
  /** Markdown notes, or null. */
  notes: string | null;
  entries: number;
  totalMs: number;
  lastStartedAt: string | null;
  running: boolean;
  /** Most recent entries, newest first. */
  recent: TimerEntry[];
  /** What this person may do with it (the server checks again). */
  canEdit: boolean;
  canDelete: boolean;
  canAssign: boolean;
};

export type ClientNode = {
  /** null for projects without a client. */
  id: string | null;
  name: string;
  code: string | null;
  /** Hex of the color. */
  color: string | null;
  /** Palette name of the color (what the edit form stores). */
  colorName: string | null;
  notes: string | null;
  /** ISO code and default hourly rate (cents); the rate only for those who may see it. */
  currency: string | null;
  rateCents: number | null;
  properties: Property[];
  projects: ProjectNode[];
  canManage: boolean;
  /** May create a project under this client (the organization-wide right, or leading it). */
  canCreateProject: boolean;
  /** May put people on this client. */
  canAssign: boolean;
};

const RECENT_ENTRIES = 5;

/** Clients with their projects (and tracked time) nested beneath; projects without a client go last. */
export function getClientTree(actor: Actor, now = new Date()): ClientNode[] {
  const history = getEntries(actor, {}, now);
  const byProject = new Map<string, TimerEntry[]>();
  for (const e of history) {
    const list = byProject.get(e.projectId) ?? [];
    list.push(e);
    byProject.set(e.projectId, list);
  }

  const seesTeam = (projectId: string) => can(actor, "entry:read-all", { projectId });
  const toNode = (p: ReturnType<typeof listProjects>[number], color: string | null): ProjectNode => {
    const entries = byProject.get(p.id) ?? [];
    const totalMs = entries.reduce((sum, e) => sum + e.durationMs, 0);
    return {
      id: p.id,
      key: projectKey(p),
      name: p.name,
      color,
      archived: Boolean(p.archived),
      // Budgets are the team's business: only who may read everyone's time on the project sees them.
      plannedMinutes: seesTeam(p.id) ? p.plannedMinutes : null,
      usedShare: seesTeam(p.id) ? plannedUsage(totalMs, p.plannedMinutes) : null,
      rateCents: seesTeam(p.id) ? p.rateCents : null,
      billable: p.billable,
      properties: p.properties ?? [],
      notes: p.notes ?? null,
      entries: entries.length,
      totalMs,
      lastStartedAt: entries[0]?.startedAt ?? null,
      running: entries.some((e) => e.running),
      recent: entries.slice(0, RECENT_ENTRIES),
      canEdit: can(actor, "project:update", { projectId: p.id }),
      canDelete: can(actor, "project:delete"),
      canAssign: can(actor, "project:assign", { projectId: p.id }),
    };
  };

  const projects = listProjects(true, actor);
  const tree: ClientNode[] = listClients(actor).map((c) => {
    const color = clientColorHex(c.color) ?? null;
    return {
      id: c.id,
      name: c.name,
      code: c.code,
      color,
      colorName: c.color,
      notes: c.notes,
      currency: c.currency,
      rateCents: can(actor, "entry:read-all", { clientId: c.id }) ? c.rateCents : null,
      properties: c.properties ?? [],
      projects: projects.filter((p) => p.clientId === c.id).map((p) => toNode(p, color)),
      canManage: can(actor, "client:manage"),
      canCreateProject: canCreateProject(actor, c.id),
      canAssign: can(actor, "project:assign", { clientId: c.id }),
    };
  });
  const orphans = projects.filter((p) => !p.clientId).map((p) => toNode(p, null));
  if (orphans.length > 0)
    tree.push({
      id: null,
      name: "No client",
      code: null,
      color: null,
      colorName: null,
      notes: null,
      currency: null,
      rateCents: null,
      properties: [],
      projects: orphans,
      canManage: false,
      canCreateProject: canCreateProject(actor, null),
      canAssign: false,
    });
  return tree;
}

export type ProjectRow = ProjectNode & { client: string | null; clientId: string | null; clientSlug: string | null };

/** Flat list of all projects with their client name, ordered by name. */
export function getProjects(actor: Actor, now = new Date()): ProjectRow[] {
  return getClientTree(actor, now)
    .flatMap((c) =>
      c.projects.map((p) => ({
        ...p,
        client: c.id ? c.name : null,
        clientId: c.id,
        clientSlug: c.id ? clientSlug(c) : null,
      })),
    )
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** Your own work per day of the period as blocks on the day's clock, by project (clipped at midnight, running ones up to now). */
export function getSchedule(period: Period, actor: Actor, now = new Date()): Schedule {
  const entries = entriesBetween(addDays(period.zone, period.from, -1), period.to, actor, { mine: true });
  return daySchedule(
    period.zone,
    entries.map((e) => ({
      startedAt: e.startedAt,
      endedAt: e.endedAt,
      projectId: e.projectId,
      key: projectKey(e.project),
      name: e.project.name,
      color: clientColorHex(e.project.client?.color) ?? null,
    })),
    period.days,
    now,
  );
}

export type PeriodView = {
  /** One page of the entries that started in the period, newest first. */
  entries: Page<TimerEntry>;
  /** Tracked time per day of the period, clipped at midnight. */
  days: DayTotal[];
  totalMs: number;
};

/** `all` is every entry of the project/client (newest first); this slices it down to one period. */
function periodView(
  all: TimerEntry[],
  period: Period,
  page: number,
  now: Date,
  sort: Sort = ENTRY_DEFAULT_SORT,
): PeriodView {
  const perDay = bucketTotals(all, period.days, now);
  const days = period.days.map((d, i) => ({ label: d.label, ms: perDay[i], today: d.today }));
  const from = period.from.getTime();
  const to = period.to.getTime();
  const started = all.filter((e) => {
    const t = new Date(e.startedAt).getTime();
    return t >= from && t < to;
  });
  return { entries: paginate(sortEntries(started, sort), page), days, totalMs: days.reduce((sum, d) => sum + d.ms, 0) };
}

export type ProjectDetail = PeriodView & { project: ProjectRow };

/** A project looked up by its key (e.g. `MA-1`, case-insensitive), or undefined. */
export function getProjectDetail(
  actor: Actor,
  key: string,
  period: Period,
  page = 1,
  now = new Date(),
  sort: Sort = ENTRY_DEFAULT_SORT,
): ProjectDetail | undefined {
  const project = getProjects(actor, now).find((p) => p.key.toLowerCase() === key.toLowerCase());
  if (!project) return undefined;
  const all = getEntries(actor, {}, now).filter((e) => e.projectId === project.id);
  return { project, ...periodView(all, period, page, now, sort) };
}

/** URL segment for a client: its code, or its id if it has none. */
export const clientSlug = (c: { id: string | null; code: string | null }) => c.code ?? c.id;

export type ClientDetail = PeriodView & {
  client: ClientNode;
  /** All-time. */
  totalMs: number;
  periodMs: number;
  entryCount: number;
  lastStartedAt: string | null;
  running: boolean;
  /** Tracked time per project in the period (clipped), largest first. */
  projects: { key: string; name: string; ms: number; color: string | null }[];
};

/** A client looked up by its code (case-insensitive) or id, or undefined. */
export function getClientDetail(
  actor: Actor,
  slug: string,
  period: Period,
  page = 1,
  now = new Date(),
  sort: Sort = ENTRY_DEFAULT_SORT,
): ClientDetail | undefined {
  const client = getClientTree(actor, now).find(
    (c) => c.id !== null && (c.code?.toLowerCase() === slug.toLowerCase() || c.id === slug),
  );
  if (!client) return undefined;
  const ids = new Set(client.projects.map((p) => p.id));
  const all = getEntries(actor, {}, now).filter((e) => ids.has(e.projectId));
  const view = periodView(all, period, page, now, sort);

  const whole: Bucket = { start: period.from, end: period.to };
  const projects = client.projects
    .map((p) => ({
      key: p.key,
      name: p.name,
      color: client.color,
      ms: all.filter((e) => e.projectId === p.id).reduce((sum, e) => sum + overlapMs(e, whole, now), 0),
    }))
    .filter((p) => p.ms > 0)
    .sort((a, b) => b.ms - a.ms);

  return {
    client,
    ...view,
    periodMs: view.totalMs,
    totalMs: client.projects.reduce((sum, p) => sum + p.totalMs, 0),
    entryCount: all.length,
    lastStartedAt: all[0]?.startedAt ?? null,
    running: all.some((e) => e.running),
    projects,
  };
}

export type HistoryQuery = {
  from: string;
  to: string;
  client: string;
  project: string;
  page: number;
};
export type HistoryResult = Page<TimerEntry> & {
  /** Filters that named a client or project that doesn't exist (and were ignored). */
  unknown: string[];
};

const sameKey = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** Entries matching the /entries filters (dates are inclusive, in the viewer's zone), one page. Empty filter fields are ignored. */
export function getHistory(actor: Actor, q: HistoryQuery, zone: Zone, now = new Date()): HistoryResult {
  const unknown: string[] = [];

  let clientId: string | undefined;
  if (q.client) {
    const c = listClients(actor).find((c) => (c.code && sameKey(c.code, q.client)) || c.id === q.client);
    if (c) clientId = c.id;
    else unknown.push(`client "${q.client}"`);
  }

  let projectId: string | undefined;
  if (q.project) {
    const p = listProjects(true, actor).find((p) => sameKey(projectKey(p), q.project));
    if (p) projectId = p.id;
    else unknown.push(`project "${q.project}"`);
  }

  const entries = getEntries(
    actor,
    {
      from: q.from ? parseDate(zone, q.from) : undefined,
      to: q.to ? addDays(zone, parseDate(zone, q.to), 1) : undefined,
    },
    now,
  ).filter((e) => (!clientId || e.clientId === clientId) && (!projectId || e.projectId === projectId));

  return { ...paginateDays(sortEntries(entries, ENTRY_DEFAULT_SORT), q.page, (e) => entryDay(zone, e)), unknown };
}

export type FilterOptions = {
  clients: { slug: string; name: string; color: string | null }[];
  projects: { key: string; name: string; clientSlug: string | null; color: string | null }[];
};

/** Choices for the client and project selects. */
export function getFilterOptions(actor: Actor): FilterOptions {
  const clients = listClients(actor);
  const slugById = new Map(clients.map((c) => [c.id, c.code ?? c.id]));
  return {
    clients: clients.map((c) => ({ slug: c.code ?? c.id, name: c.name, color: clientColorHex(c.color) ?? null })),
    projects: listProjects(true, actor).map((p) => ({
      key: projectKey(p),
      name: p.name,
      clientSlug: p.clientId ? (slugById.get(p.clientId) ?? null) : null,
      color: clientColorHex(p.client?.color) ?? null,
    })),
  };
}

export type Report = {
  /** null for "all clients". */
  client: { name: string; slug: string } | null;
  month: string;
  /** Entries that started in the month, oldest first. */
  entries: TimerEntry[];
  projects: {
    key: string;
    name: string;
    client: string | null;
    clientSlug: string | null;
    color: string | null;
    entries: number;
    ms: number;
    /** Billed time: all of it for a billable project with a rate, else 0. */
    billableMs: number;
    /** The hourly rate that applies, null when none or not yours to see. */
    rate: { cents: number; currency: string } | null;
    /** `billableMs` at the rate, in cents; null without a rate. */
    amountCents: number | null;
  }[];
  totalMs: number;
  billableMs: number;
  /** What the month comes to, per currency (a report of all clients can mix them); empty without rates. */
  amounts: { currency: string; cents: number }[];
};

/**
 * A client's (or all clients') entries for a month (`YYYY-MM`), or undefined for an unknown client.
 * Entries belong to the month they *started* in and are not clipped at month ends, the usual rule for invoices.
 * Running entries count up to now.
 */
export function getReport(
  actor: Actor,
  q: { client: string; month: string },
  zone: Zone,
  now = new Date(),
): Report | undefined {
  let client: Report["client"] = null;
  let clientId: string | undefined;
  if (q.client.toLowerCase() !== "all") {
    const c = listClients(actor).find((c) => (c.code && sameKey(c.code, q.client)) || c.id === q.client);
    if (!c) return undefined;
    client = { name: c.name, slug: c.code ?? c.id };
    clientId = c.id;
  }

  const from = parseDate(zone, `${q.month}-01`);
  const entries = getEntries(actor, { from, to: addMonths(zone, from, 1) }, now)
    .filter((e) => !clientId || e.clientId === clientId)
    .reverse();

  const byProject = new Map<string, Report["projects"][number]>();
  for (const e of entries) {
    const row = byProject.get(e.projectId) ?? {
      key: e.key,
      name: e.project,
      client: e.client,
      clientSlug: e.clientSlug,
      color: e.clientColor,
      entries: 0,
      ms: 0,
      billableMs: 0,
      rate: e.rate,
      amountCents: null,
    };
    row.entries += 1;
    row.ms += e.durationMs;
    if (e.billable && e.rate) row.billableMs += e.durationMs;
    byProject.set(e.projectId, row);
  }
  // Sum the time first and round once per project, so a month never drifts by a cent per entry.
  const amounts = new Map<string, number>();
  for (const row of byProject.values()) {
    if (!row.rate) continue;
    row.amountCents = billableAmount(row.billableMs, row.rate.cents);
    amounts.set(row.rate.currency, (amounts.get(row.rate.currency) ?? 0) + row.amountCents);
  }

  return {
    client,
    month: q.month,
    entries,
    projects: [...byProject.values()].sort((a, b) => a.key.localeCompare(b.key)),
    totalMs: entries.reduce((sum, e) => sum + e.durationMs, 0),
    billableMs: [...byProject.values()].reduce((sum, p) => sum + p.billableMs, 0),
    amounts: [...amounts]
      .map(([currency, cents]) => ({ currency, cents }))
      .sort((a, b) => a.currency.localeCompare(b.currency)),
  };
}

export type TrackableProject = { key: string; name: string; client: string | null; color: string | null };

/** Projects a timer can be started on (not archived), for the start/switch dialogs. */
export function getTrackableProjects(actor: Actor): TrackableProject[] {
  if (!can(actor, "entry:track")) return [];
  return listProjects(false, actor).map((p) => ({
    key: projectKey(p),
    name: p.name,
    client: p.client?.name ?? null,
    color: clientColorHex(p.client?.color) ?? null,
  }));
}

export type RecentProject = { key: string; name: string; client: string | null; color: string | null };

/** The `limit` most recently started projects (not archived), newest first, one row per project. */
export function getRecentProjects(actor: Actor, limit = 5, now = new Date()): RecentProject[] {
  const active = new Set(listProjects(false, actor).map((p) => p.id));
  const seen = new Set<string>();
  const out: RecentProject[] = [];
  for (const e of getEntries(actor, {}, now, { mine: true })) {
    if (seen.has(e.projectId) || !active.has(e.projectId)) continue;
    seen.add(e.projectId);
    out.push({ key: e.key, name: e.project, client: e.client, color: e.clientColor });
    if (out.length === limit) break;
  }
  return out;
}

/**
 * The pinned projects that can still be tracked on, in pin order, as the same rows "recent" uses. An id that is gone,
 * archived or out of this person's reach is skipped (the stored list is never cleaned up).
 */
export function getPinnedProjects(actor: Actor, ids: readonly string[]): RecentProject[] {
  const active = new Map(listProjects(false, actor).map((p) => [p.id, p]));
  const out: RecentProject[] = [];
  for (const id of ids) {
    const p = active.get(id);
    if (!p) continue;
    out.push({
      key: projectKey(p),
      name: p.name,
      client: p.client?.name ?? null,
      color: clientColorHex(p.client?.color) ?? null,
    });
  }
  return out;
}

/** Share of the running timer's project budget already used (1 = 100%); null when idle, without a budget, or without the right to see it. */
export function getRunningUsage(actor: Actor, now = new Date()): number | null {
  const running = runningEntry(actor);
  if (!running || !can(actor, "entry:read-all", { projectId: running.projectId })) return null;
  const totalMs = getEntries(actor, {}, now)
    .filter((e) => e.projectId === running.projectId)
    .reduce((sum, e) => sum + e.durationMs, 0);
  return plannedUsage(totalMs, running.project.plannedMinutes);
}

export type LastTracked = {
  key: string;
  name: string;
  client: string | null;
  color: string | null;
  description: string | null;
};

/** Your most recent finished entry on a project you can still track on (what "Resume last" starts), or null. */
export function getLastTracked(actor: Actor, now = new Date()): LastTracked | null {
  const active = new Set(listProjects(false, actor).map((p) => p.id));
  const e = getEntries(actor, {}, now, { mine: true }).find((x) => !x.running && active.has(x.projectId));
  return e ? { key: e.key, name: e.project, client: e.client, color: e.clientColor, description: e.description } : null;
}

export type ClientChoice = { id: string; name: string; code: string | null; color: string | null; canCreate: boolean };

/** Clients for the project form's select: `canCreate` says whether the person may put a new project under it. */
export const getClientChoices = (actor: Actor): ClientChoice[] =>
  listClients(actor).map((c) => ({
    id: c.id,
    name: c.name,
    code: c.code,
    color: clientColorHex(c.color) ?? null,
    canCreate: canCreateProject(actor, c.id),
  }));

/** Colors for the client form: the palette and the one a new client would get. */
export function getClientPalette(actor: Actor): { colors: { name: string; hex: string }[]; suggested: string } {
  return { colors: CLIENT_COLORS.map((c) => ({ name: c.name, hex: c.hex })), suggested: suggestClientColor(actor) };
}

export type MergeTarget = { id: string; key: string; name: string; color: string | null };

/** Every project (archived too) a project can be merged into. */
export const getMergeTargets = (actor: Actor): MergeTarget[] =>
  listProjects(true, actor).map((p) => ({
    id: p.id,
    key: projectKey(p),
    name: p.name,
    color: clientColorHex(p.client?.color) ?? null,
  }));

export type SearchIndex = {
  clients: { slug: string; name: string; code: string | null; color: string | null }[];
  projects: { key: string; name: string; client: string | null; color: string | null; archived: boolean }[];
};

/** Everything the command menu can jump to: the clients and projects (archived too) the person may see. */
export function getSearchIndex(actor: Actor): SearchIndex {
  return {
    clients: listClients(actor).map((c) => ({
      slug: clientSlug(c) ?? c.id,
      name: c.name,
      code: c.code,
      color: clientColorHex(c.color) ?? null,
    })),
    projects: listProjects(true, actor).map((p) => ({
      key: projectKey(p),
      name: p.name,
      client: p.client?.name ?? null,
      color: clientColorHex(p.client?.color) ?? null,
      archived: Boolean(p.archived),
    })),
  };
}

/** Your own tracked time per day, from the Monday `weeks - 1` weeks before this one up to and including today. */
export function getDailyTotals(actor: Actor, zone: Zone, weeks: number, now = new Date()): DailyTotal[] {
  const from = startOfWeek(zone, addDays(zone, now, -7 * (weeks - 1)));
  const to = addDays(zone, startOfDay(zone, now), 1);
  // An entry that began the day before the window can run into it.
  const spans = entriesBetween(addDays(zone, from, -1), to, actor, { mine: true });
  const days = Math.round((to.getTime() - from.getTime()) / 86_400_000);
  return dailyTotals(spans, zone, from, days, now);
}

/** Your entries that started today, newest first. */
export function getTodayEntries(actor: Actor, zone: Zone, now = new Date()): TimerEntry[] {
  return getEntries(actor, { from: startOfDay(zone, now) }, now, { mine: true });
}

/** Your most recent entries (looking back 90 days), newest first. */
export function getLatestEntries(actor: Actor, limit = 6, now = new Date()): TimerEntry[] {
  return getEntries(actor, { from: new Date(now.getTime() - 90 * 86_400_000) }, now, { mine: true }).slice(0, limit);
}

export type BudgetRow = ProjectNode & { client: string | null };

/** Projects with a budget that you may see it for (it is blank without `entry:read-all`), the most used first. */
export function getBudgetProjects(actor: Actor, limit = 6, now = new Date()): BudgetRow[] {
  return getClientTree(actor, now)
    .flatMap((c) => c.projects.map((p) => ({ ...p, client: c.id ? c.name : null })))
    .filter((p) => !p.archived && p.plannedMinutes !== null && p.usedShare !== null)
    .sort((a, b) => (b.usedShare ?? 0) - (a.usedShare ?? 0))
    .slice(0, limit);
}
