import { log } from "@clack/prompts";
import {
  deleteMeta,
  isZone,
  localZone,
  type SyncMode,
  setMeta,
  setSyncMode,
  syncMode,
  systemZone,
  ZONE_META_KEY,
} from "@track/core";
import { defineCommand } from "citty";
import { fail } from "../lib/ui";

export default defineCommand({
  meta: { name: "config", description: "Settings of this machine" },
  args: {
    setting: { type: "positional", required: false, description: "sync or timezone" },
    value: {
      type: "positional",
      required: false,
      description: "online or local; a zone such as Europe/Berlin, or `system`",
    },
  },
  run({ args }) {
    if (args.setting === "timezone") return timezone(args.value);
    if (args.setting !== "sync")
      return fail("Settings: `track config sync [online|local]`, `track config timezone [zone|system]`.");
    if (args.value === undefined) {
      const note = process.env.TRACK_SYNC_MODE ? " (set by TRACK_SYNC_MODE)" : "";
      return console.log(`sync: ${syncMode()}${note}`);
    }
    if (args.value !== "online" && args.value !== "local") return fail("Use `online` or `local`.");
    setSyncMode(args.value as SyncMode);
    log.success(
      args.value === "online"
        ? "Online: commands pull first and push at once while you're logged in (offline they work locally)."
        : "Local: commands only use the local database; changes sync in the background.",
    );
  },
});

/** Show or set the zone this machine's days are cut in; `system` goes back to the device's own. */
function timezone(value: string | undefined) {
  if (value === undefined) {
    const note = process.env.TRACK_TZ ? " (set by TRACK_TZ)" : "";
    return console.log(`timezone: ${localZone()}${note}`);
  }
  if (value === "system") {
    deleteMeta(ZONE_META_KEY);
    return log.success(`Timezone: the device's own (${systemZone()}).`);
  }
  if (!isZone(value)) return fail(`'${value}' isn't a time zone. Use a name like Europe/Berlin, or \`system\`.`);
  setMeta(ZONE_META_KEY, value);
  log.success(`Timezone: ${value}. Today, \`log\` and times you type follow it.`);
}
