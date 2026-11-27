import {
  addDays,
  clock,
  dayKey,
  dayStart,
  durationMs,
  entriesBetween,
  formatDuration,
  isDayKey,
  localZone,
  projectKey,
  projectLabel,
  startOfMonth,
  startOfWeek,
} from "@track/core";
import { defineCommand } from "citty";
import pc from "picocolors";
import { paintClient } from "../lib/color";
import { shortId } from "../lib/pickers";
import { fail, printTable } from "../lib/ui";

export default defineCommand({
  meta: { name: "log", description: "List tracked entries (today by default)" },
  args: {
    week: { type: "boolean", description: "This week (from Monday)" },
    month: { type: "boolean", description: "This month" },
    from: { type: "string", description: "From date (YYYY-MM-DD)" },
    to: { type: "string", description: "To date, inclusive (YYYY-MM-DD)" },
    project: { type: "string", alias: "p", description: "Only this project" },
  },
  run({ args }) {
    const now = new Date();
    const zone = localZone();
    const today = dayKey(zone, now);
    for (const value of [args.from, args.to]) if (value && !isDayKey(value)) fail("Dates must look like 2026-11-24.");
    let first = today;
    let last = today;
    if (args.week) first = startOfWeek(today);
    if (args.month) first = startOfMonth(today);
    if (args.from) first = args.from;
    if (args.to) last = args.to;
    const from = dayStart(zone, first);
    const to = dayStart(zone, addDays(last, 1));

    const project = args.project?.toLowerCase();
    const list = entriesBetween(from, to)
      .filter(
        (e) =>
          !project ||
          e.project.name.toLowerCase() === project ||
          projectKey(e.project).toLowerCase() === project ||
          e.project.slug?.toLowerCase() === project,
      )
      .reverse();
    if (!list.length) return console.log(pc.dim("No entries."));

    const rows = list.map((e) => [
      pc.dim(shortId(e.id)),
      dayKey(zone, e.startedAt),
      `${clock(e.startedAt)}–${e.endedAt ? clock(e.endedAt) : pc.green("now")}`,
      formatDuration(durationMs(e, now)),
      projectLabel(e.project),
      e.project.client ? paintClient(e.project.client.name, e.project.client.color) : "",
      e.description ?? "",
    ]);
    printTable(["Id", "Date", "Time", "Duration", "Project", "Client", "Description"], rows);
    console.log(pc.dim(`\nTotal ${formatDuration(list.reduce((s, e) => s + durationMs(e, now), 0))}`));
  },
});
