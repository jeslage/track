import { linkRole, pendingCount, ROLE_LABELS, type Role, syncMode, syncState } from "@track/core";
import { defineCommand } from "citty";
import pc from "picocolors";
import { readLink, transportFor } from "../lib/server-link";
import { ago, explain } from "../lib/sync";

export default defineCommand({
  meta: { name: "whoami", description: "Which server you sync with, and as whom" },
  args: { json: { type: "boolean", description: "Machine-readable output" } },
  async run({ args }) {
    const link = readLink();
    const state = syncState();
    const local = { lastSyncedAt: state.lastSyncedAt, pending: state.linked ? pendingCount() : 0 };
    if (!link) {
      if (args.json) console.log(JSON.stringify({ loggedIn: false, ...local }));
      else console.log(`${pc.dim("○")} Not logged in. Sync with: track login <url>`);
      return;
    }
    let me: Awaited<ReturnType<ReturnType<typeof transportFor>["me"]>> | undefined;
    let problem: string | undefined;
    try {
      me = await transportFor(link).me();
    } catch (e) {
      problem = (explain(e) as Error).message;
    }
    if (args.json) {
      console.log(
        JSON.stringify({
          loggedIn: true,
          url: link.url,
          online: !!me,
          userId: me?.userId ?? null,
          orgId: me?.orgId ?? null,
          label: me?.label ?? null,
          role: me?.role ?? linkRole(),
          mode: syncMode(),
          error: problem ?? null,
          authFailed: state.authFailed !== null,
          ...local,
        }),
      );
      return;
    }
    console.log(
      `${me ? pc.green("●") : pc.yellow("●")} ${pc.bold(new URL(link.url).host)}${me ? ` as ${pc.bold(me.label ?? me.userId)}` : ""}`,
    );
    const role = me?.role ?? linkRole();
    if (role) console.log(`  role: ${ROLE_LABELS[role as Role] ?? role}`);
    if (problem) console.log(pc.yellow(`  ${problem}`));
    console.log(`  last synced ${ago(local.lastSyncedAt)} · ${local.pending} waiting to sync · ${syncMode()} mode`);
  },
});
