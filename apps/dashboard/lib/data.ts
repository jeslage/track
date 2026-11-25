import "./db";
import {
  CLIENT_COLORS,
  clientColorHex,
  durationMs,
  entriesBetween,
  isForgotten,
  listClients,
  listProjects,
  plannedUsage,
  projectKey,
  runningEntry,
  suggestClientColor,
} from "@track/core";
import { addDays, addMonths, type Bucket, bucketTotals, hourlyHeatmap, overlapMs, parseDate } from "./buckets";
import { ENTRY_DEFAULT_SORT, parseEntrySort, sortEntries } from "./entry-sort";
import { type Page, paginate } from "./paginate";
import type { Period } from "./period";
import type { Sort } from "./sort";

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

export function getRunningTimers(): RunningTimer[] {
  const entry = runningEntry();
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
  heatmap: number[][];
};

/** Tracked time in a period. Entries are clipped at midnight (and at the period edges); running ones count up to now. */
export function getPeriodStats(period: Period, now = new Date()): PeriodStats {
  // Entries are selected by start time, so look back a day to catch ones that began before the period and run into it.
  const entries = entriesBetween(addDays(period.from, -1), period.to);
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
    heatmap: hourlyHeatmap(spans, whole, now),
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
  tags: string[];
  startedAt: string;
  endedAt: string | null;
  durationMs: number;
  running: boolean;
};

const toTimerEntry = (e: ReturnType<typeof entriesBetween>[number], now: Date): TimerEntry => ({
  id: e.id,
  projectId: e.projectId,
  clientId: e.project.clientId,
  key: projectKey(e.project),
  project: e.project.name,
  client: e.project.client?.name ?? null,
  clientSlug: e.project.client ? clientSlug(e.project.client) : null,
  clientColor: clientColorHex(e.project.client?.color) ?? null,
  description: e.description,
  tags: e.tags ?? [],
  startedAt: e.startedAt,
  endedAt: e.endedAt,
  durationMs: durationMs(e, now),
  running: e.endedAt === null,
});

/** Entries that started in `[from, to)`, newest first (includes the running one). Defaults to every entry ever. */
export function getEntries(range: { from?: Date; to?: Date } = {}, now = new Date()): TimerEntry[] {
  const from = range.from ?? new Date(0);
  const to = range.to ?? addDays(now, 1);
  return entriesBetween(from, to).map((e) => toTimerEntry(e, now));
}

export type ProjectNode = {
  id: string;
  key: string;
  name: string;
  /** Hex of the client's color. */
  color: string | null;
  tags: string[];
  archived: boolean;
  /** Planned budget in minutes, null when none. */
  plannedMinutes: number | null;
  /** Share of the budget used (1 = 100%, may exceed it), null without a budget. */
  usedShare: number | null;
  entries: number;
  totalMs: number;
  lastStartedAt: string | null;
  running: boolean;
  /** Most recent entries, newest first. */
  recent: TimerEntry[];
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
  projects: ProjectNode[];
};

const RECENT_ENTRIES = 5;

/** Clients with their projects (and tracked time) nested beneath; projects without a client go last. */
export function getClientTree(now = new Date()): ClientNode[] {
  const history = getEntries({}, now);
  const byProject = new Map<string, TimerEntry[]>();
  for (const e of history) {
    const list = byProject.get(e.projectId) ?? [];
    list.push(e);
    byProject.set(e.projectId, list);
  }

  const toNode = (p: ReturnType<typeof listProjects>[number], color: string | null): ProjectNode => {
    const entries = byProject.get(p.id) ?? [];
    const totalMs = entries.reduce((sum, e) => sum + e.durationMs, 0);
    return {
      id: p.id,
      key: projectKey(p),
      name: p.name,
      color,
      tags: p.tags ?? [],
      archived: Boolean(p.archived),
      plannedMinutes: p.plannedMinutes,
      usedShare: plannedUsage(totalMs, p.plannedMinutes),
      entries: entries.length,
      totalMs,
      lastStartedAt: entries[0]?.startedAt ?? null,
      running: entries.some((e) => e.running),
      recent: entries.slice(0, RECENT_ENTRIES),
    };
  };

  const projects = listProjects(true);
  const tree: ClientNode[] = listClients().map((c) => {
    const color = clientColorHex(c.color) ?? null;
    return {
      id: c.id,
      name: c.name,
      code: c.code,
      color,
      colorName: c.color,
      notes: c.notes,
      projects: projects.filter((p) => p.clientId === c.id).map((p) => toNode(p, color)),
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
      projects: orphans,
    });
  return tree;
}

export type ProjectRow = ProjectNode & { client: string | null; clientId: string | null; clientSlug: string | null };

/** Flat list of all projects with their client name, ordered by name. */
export function getProjects(now = new Date()): ProjectRow[] {
  return getClientTree(now)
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
  key: string,
  period: Period,
  page = 1,
  now = new Date(),
  sort: Sort = ENTRY_DEFAULT_SORT,
): ProjectDetail | undefined {
  const project = getProjects(now).find((p) => p.key.toLowerCase() === key.toLowerCase());
  if (!project) return undefined;
  const all = getEntries({}, now).filter((e) => e.projectId === project.id);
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
  slug: string,
  period: Period,
  page = 1,
  now = new Date(),
  sort: Sort = ENTRY_DEFAULT_SORT,
): ClientDetail | undefined {
  const client = getClientTree(now).find(
    (c) => c.id !== null && (c.code?.toLowerCase() === slug.toLowerCase() || c.id === slug),
  );
  if (!client) return undefined;
  const ids = new Set(client.projects.map((p) => p.id));
  const all = getEntries({}, now).filter((e) => ids.has(e.projectId));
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
  sort?: string;
  dir?: string;
};
export type HistoryResult = Page<TimerEntry> & {
  /** Filters that named a client or project that doesn't exist (and were ignored). */
  unknown: string[];
};

const sameKey = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** Entries matching the /entries filters (dates are inclusive, in local time), one page. Empty filter fields are ignored. */
export function getHistory(q: HistoryQuery, now = new Date()): HistoryResult {
  const unknown: string[] = [];

  let clientId: string | undefined;
  if (q.client) {
    const c = listClients().find((c) => (c.code && sameKey(c.code, q.client)) || c.id === q.client);
    if (c) clientId = c.id;
    else unknown.push(`client "${q.client}"`);
  }

  let projectId: string | undefined;
  if (q.project) {
    const p = listProjects(true).find((p) => sameKey(projectKey(p), q.project));
    if (p) projectId = p.id;
    else unknown.push(`project "${q.project}"`);
  }

  const entries = getEntries(
    { from: q.from ? parseDate(q.from) : undefined, to: q.to ? addDays(parseDate(q.to), 1) : undefined },
    now,
  ).filter((e) => (!clientId || e.clientId === clientId) && (!projectId || e.projectId === projectId));

  return { ...paginate(sortEntries(entries, parseEntrySort(q)), q.page), unknown };
}

export type FilterOptions = {
  clients: { slug: string; name: string }[];
  projects: { key: string; name: string; clientSlug: string | null }[];
};

/** Choices for the client and project selects. */
export function getFilterOptions(): FilterOptions {
  const clients = listClients();
  const slugById = new Map(clients.map((c) => [c.id, c.code ?? c.id]));
  return {
    clients: clients.map((c) => ({ slug: c.code ?? c.id, name: c.name })),
    projects: listProjects(true).map((p) => ({
      key: projectKey(p),
      name: p.name,
      clientSlug: p.clientId ? (slugById.get(p.clientId) ?? null) : null,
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
  }[];
  totalMs: number;
};

/**
 * A client's (or all clients') entries for a month (`YYYY-MM`), or undefined for an unknown client.
 * Entries belong to the month they *started* in and are not clipped at month ends, the usual rule for invoices.
 * Running entries count up to now.
 */
export function getReport(q: { client: string; month: string }, now = new Date()): Report | undefined {
  let client: Report["client"] = null;
  let clientId: string | undefined;
  if (q.client.toLowerCase() !== "all") {
    const c = listClients().find((c) => (c.code && sameKey(c.code, q.client)) || c.id === q.client);
    if (!c) return undefined;
    client = { name: c.name, slug: c.code ?? c.id };
    clientId = c.id;
  }

  const from = parseDate(`${q.month}-01`);
  const entries = getEntries({ from, to: addMonths(from, 1) }, now)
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
    };
    row.entries += 1;
    row.ms += e.durationMs;
    byProject.set(e.projectId, row);
  }

  return {
    client,
    month: q.month,
    entries,
    projects: [...byProject.values()].sort((a, b) => a.key.localeCompare(b.key)),
    totalMs: entries.reduce((sum, e) => sum + e.durationMs, 0),
  };
}

export type TrackableProject = { key: string; name: string; client: string | null };

/** Projects a timer can be started on (not archived), for the start/switch dialogs. */
export function getTrackableProjects(): TrackableProject[] {
  return listProjects().map((p) => ({ key: projectKey(p), name: p.name, client: p.client?.name ?? null }));
}

export type RecentProject = { key: string; name: string; client: string | null; color: string | null };

/** The `limit` most recently started projects (not archived), newest first, one row per project. */
export function getRecentProjects(limit = 5, now = new Date()): RecentProject[] {
  const active = new Set(listProjects().map((p) => p.id));
  const seen = new Set<string>();
  const out: RecentProject[] = [];
  for (const e of getEntries({}, now)) {
    if (seen.has(e.projectId) || !active.has(e.projectId)) continue;
    seen.add(e.projectId);
    out.push({ key: e.key, name: e.project, client: e.client, color: e.clientColor });
    if (out.length === limit) break;
  }
  return out;
}

export type ClientChoice = { id: string; name: string; code: string | null };

/** Clients for the project form's select. */
export const getClientChoices = (): ClientChoice[] =>
  listClients().map((c) => ({ id: c.id, name: c.name, code: c.code }));

/** Colors for the client form: the palette and the one a new client would get. */
export function getClientPalette(): { colors: { name: string; hex: string }[]; suggested: string } {
  return { colors: CLIENT_COLORS.map((c) => ({ name: c.name, hex: c.hex })), suggested: suggestClientColor() };
}

export type MergeTarget = { id: string; key: string; name: string };

/** Every project (archived too) a project can be merged into. */
export const getMergeTargets = (): MergeTarget[] =>
  listProjects(true).map((p) => ({ id: p.id, key: projectKey(p), name: p.name }));
