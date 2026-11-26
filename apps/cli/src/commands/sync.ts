import { log } from "@clack/prompts";
import { SyncBusyError } from "@track/core";
import { defineCommand } from "citty";
import pc from "picocolors";
import { readLink } from "../lib/server-link";
import { describeSummary, runSync } from "../lib/sync";
import { fail } from "../lib/ui";

export default defineCommand({
  meta: { name: "sync", description: "Send your changes to the server and fetch everyone else's" },
  args: {
    json: { type: "boolean", description: "Machine-readable result" },
    quiet: { type: "boolean", description: "Print nothing (for background use)" },
  },
  async run({ args }) {
    const link = readLink();
    if (!link) {
      if (args.quiet) return;
      if (args.json) return jsonError("Not logged in. Run `track login <url>`.");
      return fail("Not logged in. Run `track login <url>`.");
    }
    // A background sync that finds another one running waits for it and tries again, so a change made just after
    // the other one pushed still goes out.
    for (let attempt = 0; ; attempt++) {
      try {
        const summary = await runSync(link);
        if (args.quiet) return;
        if (args.json) return console.log(JSON.stringify({ ok: true, ...summary }));
        const lines = describeSummary(summary);
        if (!lines.length) return console.log(`${pc.green("✔")} Up to date`);
        console.log(`${pc.green("✔")} Synced`);
        for (const line of lines) console.log(`  ${line.startsWith("!") ? pc.yellow(line) : line}`);
        return;
      } catch (e) {
        if (args.quiet && e instanceof SyncBusyError && attempt < 4) {
          await Bun.sleep(1500);
          continue;
        }
        if (args.quiet) return; // a background sync never complains; the next one tries again
        const message = e instanceof Error ? e.message : String(e);
        if (e instanceof SyncBusyError)
          return args.json ? console.log(JSON.stringify({ ok: true, busy: true })) : log.info(message);
        if (args.json) return jsonError(message);
        fail(message);
      }
    }
  },
});

function jsonError(message: string): never {
  console.log(JSON.stringify({ error: message }));
  process.exit(1);
}
