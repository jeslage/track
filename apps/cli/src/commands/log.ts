import { clock, durationMs, entriesBetween, formatDuration, projectKey, projectLabel, startOfDay } from "@track/core";
import { defineCommand } from "citty";
import pc from "picocolors";
import { paintClient } from "../lib/color";
import { shortId } from "../lib/pickers";
import { fail, printTable } from "../lib/ui";

const DAY = 864e5;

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
    const today = startOfDay(now);
    let from = today;
    let to = new Date(today.getTime() + DAY);
    if (args.week) from = new Date(today.getTime() - ((today.getDay() + 6) % 7) * DAY);
    if (args.month) from = new Date(now.getFullYear(), now.getMonth(), 1);
    if (args.from) from = new Date(`${args.from}T00:00`);
    if (args.to) to = new Date(new Date(`${args.to}T00:00`).getTime() + DAY);
    if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) fail("Dates must look like 2026-11-24.");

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
      new Date(e.startedAt).toLocaleDateString("en-CA"),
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
