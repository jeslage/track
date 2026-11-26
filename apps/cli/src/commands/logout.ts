import { log } from "@clack/prompts";
import { pendingCount, resetSync } from "@track/core";
import { defineCommand } from "citty";
import { removeLink } from "../lib/server-link";

export default defineCommand({
  meta: { name: "logout", description: "Stop syncing with the server" },
  args: {
    reset: {
      type: "boolean",
      description: "Also forget the server: everything here will be uploaded again to the next one you log in to",
    },
  },
  run({ args }) {
    const had = removeLink();
    if (args.reset) {
      resetSync();
      log.success(`Logged out and forgot the server. ${pendingCount()} items will be uploaded to the next one.`);
    } else if (had) log.success("Logged out. Your data stays here; `track login` picks up where you left off.");
    else log.info("You weren't logged in.");
  },
});
