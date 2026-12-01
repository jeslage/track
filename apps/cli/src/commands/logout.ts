import { hostname } from "node:os";
import { log } from "@clack/prompts";
import { forgetLinkScope, pendingCount, resetSync } from "@track/core";
import { signOut } from "@track/sync";
import { defineCommand } from "citty";
import pkg from "../../package.json";
import { readLink, removeLink } from "../lib/server-link";

export default defineCommand({
  meta: { name: "logout", description: "Stop syncing with the server" },
  args: {
    reset: {
      type: "boolean",
      description: "Also forget the server: everything here will be uploaded again to the next one you log in to",
    },
  },
  async run({ args }) {
    const link = readLink();
    // Ends this device's login on the server too, when it can (a server with accounts); otherwise it just stays unused.
    const ended = link
      ? await signOut({ url: link.url, token: link.token, userAgent: `track/${pkg.version} (${hostname()})` })
      : false;
    const had = removeLink();
    forgetLinkScope(); // not under the server's rules any more
    if (args.reset) {
      resetSync();
      log.success(
        `Logged out and forgot the server. ${pendingCount()} items will be uploaded to the next one. For data that must stay apart, use a separate profile instead (\`track profile add <name>\`).`,
      );
    } else if (had)
      log.success(
        `Logged out${ended ? " (this device's login was ended on the server)" : ""}. Your data stays here; \`track login\` picks up where you left off.`,
      );
    else log.info("You weren't logged in.");
  },
});
