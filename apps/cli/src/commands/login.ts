import { hostname } from "node:os";
import { confirm, intro, log, outro, password, spinner, text } from "@clack/prompts";
import { clearAuthFailed, linkedUserId, pendingCount, syncState } from "@track/core";
import { DeviceFlowError, deviceLogin } from "@track/sync";
import { defineCommand } from "citty";
import pc from "picocolors";
import pkg from "../../package.json";
import { openBrowser } from "../lib/browser";
import { isInsecure, normalizeUrl, type ServerLink, transportFor, writeLink } from "../lib/server-link";
import { describeSummary, explain, runSync } from "../lib/sync";
import { fail, guard, orFail, task } from "../lib/ui";

/** How this machine shows up in the owner's list of logged-in devices. */
const userAgent = `track/${pkg.version} (${hostname()})`;

/** The browser login: show a code, wait until the owner approves it on the server's page, get a token. */
async function viaBrowser(url: string): Promise<string> {
  const s = spinner();
  try {
    const { token } = await deviceLogin({
      url,
      userAgent,
      onCode: (code) => {
        log.step(`Open ${pc.bold(code.verificationUri)} and enter the code ${pc.bold(code.userCode)}`);
        // The page without the code: you type it, so a code can't be slipped in through a link.
        if (openBrowser(code.verificationUri)) log.info("Opening it in your browser…");
        s.start("Waiting for you to approve it");
      },
    });
    s.stop("Approved");
    return token;
  } catch (e) {
    s.error("Not logged in");
    throw e;
  }
}

export default defineCommand({
  meta: { name: "login", description: "Sync with a track server" },
  args: {
    url: { type: "positional", required: false, description: "The server's address, e.g. https://track.example.com" },
    token: {
      type: "string",
      description:
        "A shared token instead of the browser login (servers without accounts; keeps it out of your shell history if you leave it out and are asked)",
    },
    sync: { type: "boolean", default: true, description: "Sync right away (--no-sync to only log in)" },
    "upload-existing": {
      type: "boolean",
      description: "Upload what this database already holds to the server, without asking",
    },
    yes: { type: "boolean", alias: "y", description: "No questions (needs the address)" },
  },
  async run({ args }) {
    intro(pc.inverse(" track login "));
    const address =
      args.url ??
      (args.yes
        ? fail("The server address is needed. Pass it, or run without --yes to be asked.")
        : guard(await text({ message: "Server address", placeholder: "https://track.example.com" })));
    const url = orFail(() => normalizeUrl(address));
    if (isInsecure(url))
      log.warn(
        "This address isn't encrypted (http): your login and your data would travel in clear text. Use https if you can.",
      );

    let token = args.token?.trim();
    if (!token) {
      try {
        token = await viaBrowser(url);
      } catch (e) {
        if (!(e instanceof DeviceFlowError)) throw e;
        // A server that doesn't have accounts uses one shared token: ask for it, unless we may not ask.
        if (e.code !== "not_accounts" || args.yes) fail(e.message);
        log.info("This server uses a shared token.");
        token = guard(
          await password({ message: "Token", validate: (v) => (v ? undefined : "Enter the token") }),
        ).trim();
      }
    }

    const link: ServerLink = { url, token };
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

    const pinned = linkedUserId();
    if (pinned && pinned !== me.userId)
      fail(
        "This database is linked to a different account. Run `track logout --reset` first to log in as someone else.",
      );

    // A database that never synced still holds everything the first sync will upload: make sure that is meant.
    const waiting = linked ? 0 : pendingCount();
    if (waiting > 0 && !args.yes && !args["upload-existing"]) {
      log.warn(
        `This database has ${waiting} items that will be uploaded to ${pc.bold(new URL(url).host)}. For data that must stay apart, use a separate profile (\`track profile add <name>\`).`,
      );
      if (!process.stdin.isTTY) fail("Not logged in. Pass --upload-existing if they should be uploaded.");
      if (!guard(await confirm({ message: "Upload them?", initialValue: false }))) fail("Not logged in.");
    }

    writeLink(link);
    clearAuthFailed();
    log.success(`Logged in to ${pc.bold(new URL(url).host)} as ${pc.bold(me.label ?? me.userId)}`);
    if (!args.sync) return outro("Run `track sync` to sync.");

    const summary = await task("Syncing", () => runSync(link));
    for (const line of describeSummary(summary)) log.message(line);
    outro(pc.green("Done. Your timers now sync in the background."));
  },
});
