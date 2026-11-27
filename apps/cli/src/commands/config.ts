import { log } from "@clack/prompts";
import { type SyncMode, setSyncMode, syncMode } from "@track/core";
import { defineCommand } from "citty";
import { fail } from "../lib/ui";

export default defineCommand({
  meta: { name: "config", description: "Settings of this machine" },
  args: {
    setting: { type: "positional", required: false, description: "sync" },
    value: { type: "positional", required: false, description: "online or local" },
  },
  run({ args }) {
    if (args.setting !== "sync") return fail("Settings: `track config sync [online|local]`.");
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
