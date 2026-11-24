# AGENTS.md

Guidance for coding agents working on track, a personal time-tracking tool. A Bun + Turborepo monorepo, currently with a CLI; a dashboard and a status-bar app may follow. CLI conventions follow ~/Projects/_private/bronco-cli.

## Commands (run from the repo root)

```sh
bun install
bun run test                     # turbo: tests in every package
bun run typecheck                # turbo: tsc in every package; must be clean
bun run lint                     # biome for the whole repo; `bun run format` fixes
bun run dev <args>               # run the CLI from source, e.g. bun run dev start
bun run dev:dashboard            # Next.js dashboard on :3000 (TRACK_DB=... to use a temp db)
bun run build                    # compile apps/cli/dist/track
bun run install-bin              # build and install to ~/.local/bin/track
bun run db:generate              # after editing packages/db/src/schema.ts
```

## Layout and where code goes

```
apps/cli/        @track/cli    the `track` binary: commands + terminal/prompt code (citty, @clack/prompts)
apps/dashboard/  @track/dashboard  Next.js (App Router) + Tailwind v4 + shadcn/ui; read-only, runs under Bun
packages/core/   @track/core   logic on top of the db: clients, projects, entries, detect, time. No UI.
packages/db/     @track/db     drizzle schema, migrations, drizzle-kit config, SQLite driver, db path
```

- Dependency direction: `apps/* → core → db`. Apps may import `@track/db` for schema types.
- Prompts, spinners, printing → the app. Queries and rules → `@track/core`. Tables, migrations, drivers → `@track/db`.
- A new app goes in `apps/<name>`. It must not carry its own schema or migrations.
- Internal packages export TypeScript source (no build step); Bun runs and bundles it directly.
- The driver is pluggable: `packages/db/src/open.ts` (`useDatabase`, `getDb`), `@track/db/bun` provides `useBunSqlite()`, which an app calls at startup (see `apps/cli/src/index.ts`). Only `packages/db/src/bun.ts` may import `bun:sqlite`. A Node app would add a better-sqlite3 opener there.
- The dashboard runs under Bun (`bun --bun next ...`) so it can use `useBunSqlite()`. Server-only: `apps/dashboard/lib/db.ts` registers the driver, `lib/data.ts` wraps core. Pages that read the db must stay dynamic (`force-dynamic`) so builds never open the db. shadcn components live in `components/ui`.
- The database file is outside the repo: `$TRACK_DB`, else `~/.local/share/track/track.db` (`dbPath()`).

## Database changes

Edit `packages/db/src/schema.ts`, run `bun run db:generate` (drizzle-kit + embeds the SQL into `src/migrations.generated.ts`, then formats it), commit `drizzle/` and the generated file. Migrations are applied on first `getDb()` via `PRAGMA user_version`, with a backup copy first.

## Conventions

- Prompts wrapped in `guard()`, user errors via `fail()`; anything a prompt asks is also a flag; `-y` accepts defaults.
- A timer running longer than `$TRACK_FORGOTTEN_HOURS` (default 10) counts as forgotten: `status` warns, `stop`/`start`/`switch` ask when work actually ended (`chooseStopTime` in `apps/cli/src/lib/tracking.ts`).
- Projects have Jira-style keys `<client code>-<number>` (e.g. `MA-1`; `INT-n` without a client, prefix via `$TRACK_INTERNAL_PREFIX`). The number counts per client, is stored on the project and never reused; the key is derived (`projectKey`/`projectLabel` in core), so renaming a client code changes keys. `-p MA-1` works everywhere a project name does.
- Drizzle relational queries need `.sync()`.
- Times are stored as UTC ISO strings; durations are derived. Sync-ready rows: uuid ids, `updated_at`, soft delete via `deleted_at`.
- `track status --json` is the stable integration point for other tools (e.g. a menubar app): `{ running: {key, project, description, startedAt, elapsedMs, forgotten} | null, todayMs }`.
- Tests set `TRACK_DB` to a temp file and register the driver in `test/setup.ts` (bunfig preload); never touch the real database.
- Conventional Commits; formatting is Biome.
