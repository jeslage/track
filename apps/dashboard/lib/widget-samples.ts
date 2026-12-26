// Made-up data for the widget previews in the "Add widget" drawer: the same widget views, fed with these instead of
// the person's own time. Pure and deterministic (the same day gives the same picture), zone first like the rest.

import { addDays as addDayKeys, dayKey, type Zone, zonedInstant } from "@track/core/pure";
import { addDays, startOfDay, startOfWeek } from "@/lib/buckets";
import type { PeriodStats } from "@/lib/data";
import {
  averageDay,
  type DailyTotal,
  type DayBlock,
  dailyTotals,
  dayAxis,
  type Schedule,
  type ViewEntry,
  weekGroups,
} from "@/lib/widget-stats";

const H = 3_600_000;
const M = 60_000;
/** A repeatable value in [0, 1) for position `i`. */
const pseudo = (i: number) => ((i * 37 + 11) % 97) / 97;

export const SAMPLE_CLIENTS = [
  { name: "Acme", color: "#3b82f6" },
  { name: "Globex", color: "#f97316" },
  { name: "Initech", color: "#10b981" },
] as const;

export const SAMPLE_PROJECTS = [
  { key: "AC-1", name: "Website", color: SAMPLE_CLIENTS[0].color, share: 0.42 },
  { key: "GL-1", name: "Mobile app", color: SAMPLE_CLIENTS[1].color, share: 0.3 },
  { key: "AC-2", name: "Support", color: SAMPLE_CLIENTS[0].color, share: 0.16 },
  { key: "IN-1", name: "Reports", color: SAMPLE_CLIENTS[2].color, share: 0.12 },
] as const;

/** A period's worth of stats: weekdays busy, weekends quiet, the clients and projects in fixed shares. */
export function sampleStats(days: { label: string; today: boolean }[]): PeriodStats {
  const perDay = days.map((_, i) => (i % 7 >= 5 ? 0 : Math.round((4 + pseudo(i) * 4) * H)));
  const totalMs = perDay.reduce((a, b) => a + b, 0);
  const clientShare = SAMPLE_CLIENTS.map((c) =>
    SAMPLE_PROJECTS.filter((p) => p.color === c.color).reduce((a, p) => a + p.share, 0),
  );
  return {
    todayMs: days.some((d) => d.today) ? Math.round(5.5 * H) : 0,
    totalMs,
    days: days.map((d, i) => ({
      label: d.label,
      ms: perDay[i],
      today: d.today,
      clientMs: clientShare.map((share) => Math.round(perDay[i] * share)),
    })),
    projects: SAMPLE_PROJECTS.map((p) => ({
      key: p.key,
      name: p.name,
      ms: Math.round(totalMs * p.share),
      color: p.color,
    })),
    clients: SAMPLE_CLIENTS.map((c, i) => ({
      name: c.name,
      ms: Math.round(totalMs * clientShare[i]),
      color: c.color,
    })).sort((a, b) => b.ms - a.ms),
  };
}

/** The period's days as blocks of work: weekdays from about 08:30, a lunch break, the sample projects taking turns. */
export function sampleSchedule(days: { key: string; label: string; today: boolean }[]): Schedule {
  const series = SAMPLE_PROJECTS.map((p) => ({ id: p.key, key: p.key, name: p.name, color: p.color, ms: 0 }));
  const scheduled = days.map((d, i) => {
    const blocks: DayBlock[] = [];
    if (i % 7 < 5 && pseudo(i + 3) > 0.12) {
      let at = 8 * 60 + 15 + Math.round(pseudo(i) * 90); // arrives between 08:15 and 09:45
      const parts = 2 + (i % 3); // 2 to 4 stretches, a lunch break after the first two
      for (let j = 0; j < parts; j++) {
        const length = 45 + Math.round(pseudo(i * 5 + j) * 135);
        blocks.push({ from: at, to: at + length, series: Math.floor(pseudo(i * 3 + j + 7) * SAMPLE_PROJECTS.length) });
        at += length + (j === 1 ? 45 : 10);
      }
    }
    for (const b of blocks) series[b.series].ms += (b.to - b.from) * M;
    return {
      key: d.key,
      label: d.label,
      today: d.today,
      ms: blocks.reduce((a, b) => a + (b.to - b.from) * M, 0),
      blocks,
    };
  });
  return {
    series,
    days: scheduled,
    weeks: weekGroups(days.map((d) => d.key)),
    average: averageDay(scheduled),
    axis: dayAxis(scheduled.flatMap((d) => d.blocks)),
  };
}

/** Per day over `weeks` weeks ending today, like `getDailyTotals`, with made-up hours (weekdays only, some gaps). */
export function sampleDaily(zone: Zone, weeks: number, now: Date): DailyTotal[] {
  const from = startOfWeek(zone, addDays(zone, now, -7 * (weeks - 1)));
  const to = addDays(zone, startOfDay(zone, now), 1);
  const days = Math.round((to.getTime() - from.getTime()) / 86_400_000);
  return dailyTotals([], zone, from, days, now).map((d, i) => ({
    key: d.key,
    ms: i % 7 >= 5 || pseudo(i + 3) < 0.15 ? 0 : Math.round((1 + pseudo(i) * 7) * H),
  }));
}

export type SampleNames = { design: string; standup: string; build: string; review: string; docs: string };

const at = (zone: Zone, key: string, hm: string): string => {
  const [y, m, d] = key.split("-").map(Number);
  const [h, min] = hm.split(":").map(Number);
  return zonedInstant(zone, y, m, d, h, min).toISOString();
};
const entry = (
  id: string,
  zone: Zone,
  key: string,
  from: string,
  to: string,
  project: string,
  color: string,
  description: string,
): ViewEntry => {
  const startedAt = at(zone, key, from);
  const endedAt = at(zone, key, to);
  return {
    id,
    project,
    clientColor: color,
    description,
    startedAt,
    endedAt,
    durationMs: Date.parse(endedAt) - Date.parse(startedAt),
  };
};

/** Today's entries, newest first, with a lunch break and a gap in the afternoon. */
export function sampleToday(zone: Zone, now: Date, n: SampleNames): ViewEntry[] {
  const key = dayKey(zone, now);
  return [
    entry("s4", zone, key, "15:30", "16:45", "Reports", SAMPLE_CLIENTS[2].color, n.docs),
    entry("s3", zone, key, "13:00", "14:30", "Mobile app", SAMPLE_CLIENTS[1].color, n.build),
    entry("s2", zone, key, "09:30", "12:00", "Website", SAMPLE_CLIENTS[0].color, n.design),
    entry("s1", zone, key, "09:00", "09:30", "Support", SAMPLE_CLIENTS[0].color, n.standup),
  ];
}

/** A handful of recent entries on the last few working days, newest first. */
export function sampleLatest(zone: Zone, now: Date, n: SampleNames): ViewEntry[] {
  const today = dayKey(zone, now);
  const day = (back: number) => addDayKeys(today, -back);
  return [
    entry("l1", zone, day(1), "14:00", "16:30", "Website", SAMPLE_CLIENTS[0].color, n.review),
    entry("l2", zone, day(1), "09:00", "12:00", "Mobile app", SAMPLE_CLIENTS[1].color, n.build),
    entry("l3", zone, day(2), "10:00", "11:15", "Reports", SAMPLE_CLIENTS[2].color, n.docs),
    entry("l4", zone, day(2), "08:30", "10:00", "Support", SAMPLE_CLIENTS[0].color, n.standup),
    entry("l5", zone, day(3), "13:00", "17:00", "Website", SAMPLE_CLIENTS[0].color, n.design),
  ];
}

export const SAMPLE_BUDGETS = [
  {
    key: "AC-1",
    name: "Website",
    color: SAMPLE_CLIENTS[0].color,
    totalMs: 36 * H,
    plannedMinutes: 40 * 60,
    usedShare: 0.9,
  },
  {
    key: "GL-1",
    name: "Mobile app",
    color: SAMPLE_CLIENTS[1].color,
    totalMs: 28 * H,
    plannedMinutes: 80 * 60,
    usedShare: 0.35,
  },
  {
    key: "IN-1",
    name: "Reports",
    color: SAMPLE_CLIENTS[2].color,
    totalMs: 52 * H + 30 * M,
    plannedMinutes: 50 * 60,
    usedShare: 1.05,
  },
];

export const SAMPLE_RECENT = SAMPLE_PROJECTS.map((p) => ({ key: p.key, name: p.name, client: null, color: p.color }));
