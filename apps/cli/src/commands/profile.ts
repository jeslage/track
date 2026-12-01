import { existsSync, rmSync } from "node:fs";
import { dirname } from "node:path";
import { log, text } from "@clack/prompts";
import { dbPath, profileConfigPath, profileDbPath, profilesPath, serverConfigPath } from "@track/db";
import { defineCommand } from "citty";
import pc from "picocolors";
import { activeProfile, DEFAULT_PROFILE, readRegistry, validName, writeRegistry } from "../lib/profiles";
import { readLink } from "../lib/server-link";
import { fail, guard, orFail } from "../lib/ui";

const NAME_HELP = "lowercase letters, digits and dashes, up to 32 (`default` is taken)";

/** The server a profile's login file points at, for the list. */
function hostOf(configPath: string): string | null {
  const before = process.env.TRACK_CONFIG;
  process.env.TRACK_CONFIG = configPath;
  try {
    const link = readLink();
    return link ? new URL(link.url).host : null;
  } catch {
    return null;
  } finally {
    if (before === undefined) delete process.env.TRACK_CONFIG;
    else process.env.TRACK_CONFIG = before;
  }
}

const list = defineCommand({
  meta: { name: "list", description: "The profiles, and which one is used" },
  args: { json: { type: "boolean", description: "Machine-readable output" } },
  run({ args }) {
    const registry = readRegistry();
    const active = activeProfile() ?? DEFAULT_PROFILE;
    const rows = [
      { name: DEFAULT_PROFILE, db: dbPathOf(DEFAULT_PROFILE), config: configOf(DEFAULT_PROFILE) },
      ...Object.entries(registry.profiles).map(([name, p]) => ({ name, ...p })),
    ].map((r) => ({
      ...r,
      current: (registry.current ?? DEFAULT_PROFILE) === r.name,
      active: r.name === active,
      server: hostOf(r.config),
    }));
    if (args.json) return console.log(JSON.stringify(rows));
    for (const r of rows)
      console.log(
        `${r.active ? pc.green("●") : " "} ${pc.bold(r.name)}${r.current ? pc.dim(" (current)") : ""}  ${pc.dim(r.server ?? "not synced")}`,
      );
  },
});

/** `default` means the usual paths, whatever an explicit $TRACK_DB says for this run. */
const dbPathOf = (name: string) => (name === DEFAULT_PROFILE ? defaultPath("db") : profileDbPath(name));
const configOf = (name: string) => (name === DEFAULT_PROFILE ? defaultPath("config") : profileConfigPath(name));
function defaultPath(which: "db" | "config"): string {
  const keep = { db: process.env.TRACK_DB, config: process.env.TRACK_CONFIG };
  delete process.env.TRACK_DB;
  delete process.env.TRACK_CONFIG;
  try {
    return which === "db" ? dbPath() : serverConfigPath();
  } finally {
    if (keep.db !== undefined) process.env.TRACK_DB = keep.db;
    if (keep.config !== undefined) process.env.TRACK_CONFIG = keep.config;
  }
}

const add = defineCommand({
  meta: { name: "add", description: "Create a profile: its own database and server login" },
  args: {
    name: { type: "positional", required: true, description: `Profile name: ${NAME_HELP}` },
    db: { type: "string", description: "Use this database file (e.g. to adopt an existing one)" },
    config: { type: "string", description: "Use this server login file" },
    use: { type: "boolean", description: "Make it the current profile" },
  },
  run({ args }) {
    if (!validName(args.name)) return fail(`'${args.name}' isn't a profile name: ${NAME_HELP}.`);
    const registry = orFail(() => readRegistry());
    if (registry.profiles[args.name]) return fail(`There is already a profile '${args.name}'.`);
    registry.profiles[args.name] = {
      db: args.db ?? profileDbPath(args.name),
      config: args.config ?? profileConfigPath(args.name),
    };
    if (args.use) registry.current = args.name;
    writeRegistry(registry);
    log.success(`Profile ${pc.bold(args.name)} added${args.use ? " and in use" : ""}.`);
    log.info(
      args.use
        ? "`track login <server>` links it to a server."
        : `Use it with \`track --profile ${args.name} …\` or \`track profile use ${args.name}\`.`,
    );
  },
});

const use = defineCommand({
  meta: { name: "use", description: "Make a profile the current one (`default` goes back to the usual database)" },
  args: { name: { type: "positional", required: true, description: "Profile name" } },
  run({ args }) {
    const registry = orFail(() => readRegistry());
    if (args.name !== DEFAULT_PROFILE && !registry.profiles[args.name])
      return fail(`There is no profile '${args.name}'. \`track profile list\` shows them.`);
    registry.current = args.name === DEFAULT_PROFILE ? null : args.name;
    writeRegistry(registry);
    log.success(`Using ${pc.bold(args.name)} from now on.`);
    if (process.env.TRACK_PROFILE || process.env.TRACK_DB || process.env.TRACK_CONFIG)
      log.warn("This shell sets TRACK_PROFILE, TRACK_DB or TRACK_CONFIG, which still win here.");
  },
});

const show = defineCommand({
  meta: { name: "show", description: "The profile this command line uses, with its files" },
  args: { json: { type: "boolean", description: "Machine-readable output" } },
  run({ args }) {
    const name = activeProfile() ?? DEFAULT_PROFILE;
    const info = { name, db: dbPath(), config: serverConfigPath() };
    if (args.json) return console.log(JSON.stringify(info));
    console.log(`${pc.bold(name)}\n  database  ${info.db}\n  login     ${info.config}`);
  },
});

const remove = defineCommand({
  meta: { name: "remove", description: "Forget a profile (its files stay unless --delete-data)" },
  args: {
    name: { type: "positional", required: true, description: "Profile name" },
    "delete-data": { type: "boolean", description: "Also delete its database and login (asks you to type the name)" },
    confirm: { type: "string", description: "The profile name again, to confirm --delete-data without asking" },
  },
  async run({ args }) {
    const registry = orFail(() => readRegistry());
    const profile = registry.profiles[args.name];
    if (!profile) return fail(`There is no profile '${args.name}'.`);
    if (activeProfile() === args.name) return fail("That profile is in use right now. Switch away from it first.");
    if (args["delete-data"]) {
      const typed =
        args.confirm ?? guard(await text({ message: `This deletes ${profile.db}. Type ${args.name} to confirm` }));
      if (typed !== args.name) return fail("Not confirmed; nothing was deleted.");
      for (const file of [profile.db, `${profile.db}-wal`, `${profile.db}-shm`, profile.config])
        if (existsSync(file)) rmSync(file);
      // Backups sit next to the database; leave the folder alone if anything else is in it.
      for (const dir of [dirname(profile.db), dirname(profile.config)])
        try {
          rmSync(dir, { recursive: false });
        } catch {}
    }
    delete registry.profiles[args.name];
    if (registry.current === args.name) registry.current = null;
    writeRegistry(registry);
    log.success(`Profile ${pc.bold(args.name)} removed${args["delete-data"] ? " with its data" : ""}.`);
  },
});

export default defineCommand({
  meta: { name: "profile", description: `Separate databases and server logins (list in ${profilesPath()})` },
  subCommands: { list, add, use, show, remove },
});
