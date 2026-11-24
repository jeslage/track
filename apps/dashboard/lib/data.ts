import "./db";
import {
  clientProjectCount,
  durationMs,
  entriesBetween,
  entryCount,
  isForgotten,
  listClients,
  listProjects,
  projectKey,
  runningEntry,
  startOfDay,
} from "@track/core";

export type RunningTimer = {
  id: string;
  key: string;
  project: string;
  client: string | null;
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
      description: entry.description,
      startedAt: entry.startedAt,
      elapsedMs: durationMs(entry, now),
      forgotten: isForgotten(entry, now),
    },
  ];
}

export function getClients() {
  return listClients().map((c) => ({
    id: c.id,
    name: c.name,
    code: c.code,
    color: c.color,
    projects: clientProjectCount(c.id),
  }));
}

export function getProjects() {
  return listProjects(true).map((p) => ({
    id: p.id,
    key: projectKey(p),
    name: p.name,
    client: p.client?.name ?? null,
    color: p.color,
    tags: p.tags ?? [],
    archived: Boolean(p.archived),
    entries: entryCount(p.id),
  }));
}

const DAY_LABELS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function addDays(d: Date, n: number) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
}

/** Monday 00:00 (local) of the week containing `d`. */
function startOfWeek(d: Date) {
  return addDays(startOfDay(d), -((d.getDay() + 6) % 7));
}

export type WeekStats = {
  todayMs: number;
  weekMs: number;
  /** Tracked time per day, Monday first; `today` marks the current day. */
  days: { label: string; ms: number; today: boolean }[];
  /** Tracked time per project this week, largest first. */
  projects: { key: string; name: string; ms: number }[];
};

/** Tracked time for the current week (Mon–Sun, local time). Entries are clipped at midnight; running ones count up to now. */
export function getWeekStats(now = new Date()): WeekStats {
  const weekStart = startOfWeek(now);
  const weekEnd = addDays(weekStart, 7);
  // Entries are selected by start time, so look back a day to catch ones that began before Monday and run into it.
  const entries = entriesBetween(addDays(weekStart, -1), weekEnd);

  const days = DAY_LABELS.map((label, i) => ({
    label,
    ms: 0,
    today: addDays(weekStart, i).getTime() === startOfDay(now).getTime(),
  }));
  const byProject = new Map<string, { key: string; name: string; ms: number }>();

  for (const e of entries) {
    const start = new Date(e.startedAt).getTime();
    const end = e.endedAt ? new Date(e.endedAt).getTime() : now.getTime();
    for (let i = 0; i < 7; i++) {
      const from = Math.max(start, addDays(weekStart, i).getTime());
      const to = Math.min(end, addDays(weekStart, i + 1).getTime());
      if (to <= from) continue;
      days[i].ms += to - from;
      const key = projectKey(e.project);
      const row = byProject.get(e.projectId) ?? { key, name: e.project.name, ms: 0 };
      row.ms += to - from;
      byProject.set(e.projectId, row);
    }
  }

  const todayIndex = days.findIndex((d) => d.today);
  return {
    todayMs: todayIndex >= 0 ? days[todayIndex].ms : 0,
    weekMs: days.reduce((sum, d) => sum + d.ms, 0),
    days,
    projects: [...byProject.values()].sort((a, b) => b.ms - a.ms),
  };
}

export type TimerEntry = {
  id: string;
  key: string;
  project: string;
  client: string | null;
  description: string | null;
  tags: string[];
  startedAt: string;
  endedAt: string | null;
  durationMs: number;
  running: boolean;
};

/** Every timer that ever ran, newest first (includes the running one). */
export function getTimerHistory(now = new Date()): TimerEntry[] {
  return entriesBetween(new Date(0), new Date(now.getTime() + 24 * 60 * 60 * 1000)).map((e) => ({
    id: e.id,
    key: projectKey(e.project),
    project: e.project.name,
    client: e.project.client?.name ?? null,
    description: e.description,
    tags: e.tags ?? [],
    startedAt: e.startedAt,
    endedAt: e.endedAt,
    durationMs: durationMs(e, now),
    running: e.endedAt === null,
  }));
}
