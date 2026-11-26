import { intro, log, outro, password, text } from "@clack/prompts";
import { syncState } from "@track/core";
import { defineCommand } from "citty";
import pc from "picocolors";
import { normalizeUrl, type ServerLink, transportFor, writeLink } from "../lib/server-link";
import { describeSummary, explain, runSync } from "../lib/sync";
import { fail, guard, orFail, task } from "../lib/ui";

export default defineCommand({
  meta: { name: "login", description: "Sync with a track server" },
  args: {
    url: { type: "positional", required: false, description: "The server's address, e.g. https://track.example.com" },
    token: {
      type: "string",
      description: "The server's token (leave it out to be asked: it stays out of your shell history)",
    },
    sync: { type: "boolean", default: true, description: "Sync right away (--no-sync to only log in)" },
    yes: { type: "boolean", alias: "y", description: "No questions (needs the address and --token)" },
  },
  async run({ args }) {
    intro(pc.inverse(" track login "));
    const asked = (what: string) => fail(`${what} is needed. Pass it, or run without --yes to be asked.`);
    const address =
      args.url ??
      (args.yes
        ? asked("The server address")
        : guard(await text({ message: "Server address", placeholder: "https://track.example.com" })));
    const url = orFail(() => normalizeUrl(address));
    const token =
      args.token ??
      (args.yes
        ? asked("--token")
        : guard(await password({ message: "Token", validate: (v) => (v ? undefined : "Enter the token") })));

    const link: ServerLink = { url, token: token.trim() };
    const me = await task("Checking the server", async () => {
      try {
        return await transportFor(link).me();
      } catch (e) {
        throw explain(e);
      }
    });

    const linked = syncState().serverId;
    if (linked && linked !== me.serverId)
      fail("This database is linked to a different server. Run `track logout --reset` first to link it to this one.");

    writeLink(link);
    log.success(`Logged in to ${pc.bold(new URL(url).host)} as ${pc.bold(me.userId)}`);
    if (!args.sync) return outro("Run `track sync` to sync.");

    const summary = await task("Syncing", () => runSync(link));
    for (const line of describeSummary(summary)) log.message(line);
    outro(pc.green("Done. Your timers now sync in the background."));
  },
});
