#!/usr/bin/env bun
import { linkActor, useDefaultActor } from "@track/core";
import { useBunSqlite } from "@track/db/bun";
import { defineCommand, runMain } from "citty";
import pkg from "../package.json";
import { applyProfile, readRegistry, resolveProfile, stripProfileFlag } from "./lib/profiles";

// Which profile (database + server login) this run uses; before anything opens the database. `--profile` is
// taken out of the arguments so the rest of the CLI never sees it, and the env it sets reaches the background sync.
try {
  const { argv, name } = stripProfileFlag(process.argv.slice(2));
  process.argv = [...process.argv.slice(0, 2), ...argv];
  applyProfile(resolveProfile({ flag: name, env: process.env, registry: readRegistry() }));
} catch (e) {
  console.error(e instanceof Error ? e.message : String(e));
  process.exit(1);
}

useBunSqlite();
// Linked to a team server, a command may only do what the server lets this person do (checked offline).
useDefaultActor(linkActor);

const main = defineCommand({
  meta: { name: "track", version: pkg.version, description: "Track your time per project" },
  subCommands: {
    start: () => import("./commands/start").then((m) => m.default),
    stop: () => import("./commands/stop").then((m) => m.default),
    status: () => import("./commands/status").then((m) => m.default),
    switch: () => import("./commands/switch").then((m) => m.default),
    add: () => import("./commands/add").then((m) => m.default),
    rm: () => import("./commands/rm").then((m) => m.default),
    edit: () => import("./commands/edit").then((m) => m.default),
    project: () => import("./commands/project").then((m) => m.default),
    client: () => import("./commands/client").then((m) => m.default),
    log: () => import("./commands/log").then((m) => m.default),
    login: () => import("./commands/login").then((m) => m.default),
    logout: () => import("./commands/logout").then((m) => m.default),
    whoami: () => import("./commands/whoami").then((m) => m.default),
    sync: () => import("./commands/sync").then((m) => m.default),
    config: () => import("./commands/config").then((m) => m.default),
    profile: () => import("./commands/profile").then((m) => m.default),
    update: () => import("./commands/update").then((m) => m.default),
  },
  // Online mode: bring this machine up to date before the command reads or changes anything.
  async setup() {
    await (await import("./lib/online")).syncBefore(process.argv.slice(2));
  },
  // `track` alone shows the status
  async run({ rawArgs }) {
    if (rawArgs.length === 0)
      await (await import("./commands/status")).default.run?.({ args: { _: [] }, rawArgs: [], cmd: main } as never);
  },
});

await runMain(main);
// Only reached when the command succeeded (a failing one exits before this).
const { syncAfter } = await import("./lib/online");
if (!(await syncAfter(process.argv.slice(2)))) (await import("./lib/autosync")).syncInBackground();
