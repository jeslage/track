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
bun run build:menubar            # Swift menu bar app -> apps/menubar/dist/Track.app (needs swift)
bun run install-menubar          # same, installed to /Applications/Track.app
bun run db:generate              # after editing packages/db/src/schema.ts
```

## Layout and where code goes

```
apps/cli/        @track/cli    the `track` binary: commands + terminal/prompt code (citty, @clack/prompts)
apps/dashboard/  @track/dashboard  Next.js (App Router) + Tailwind v4 + shadcn/ui; read-only, runs under Bun
apps/menubar/    @track/menubar   macOS menu bar app in Swift (SwiftPM); talks to track only through the CLI's --json
packages/core/   @track/core   logic on top of the db: clients, projects, entries, detect, time. No UI.
packages/db/     @track/db     drizzle schema, migrations, drizzle-kit config, SQLite driver, db path
```

- Dependency direction: `apps/* → core → db`. Apps may import `@track/db` for schema types.
- Prompts, spinners, printing → the app. Queries and rules → `@track/core`. Tables, migrations, drivers → `@track/db`.
- A new app goes in `apps/<name>`. It must not carry its own schema or migrations.
- Internal packages export TypeScript source (no build step); Bun runs and bundles it directly.
- The driver is pluggable: `packages/db/src/open.ts` (`useDatabase`, `getDb`), `@track/db/bun` provides `useBunSqlite()`, which an app calls at startup (see `apps/cli/src/index.ts`). Only `packages/db/src/bun.ts` may import `bun:sqlite`. A Node app would add a better-sqlite3 opener there.
- The dashboard runs under Bun (`bun --bun next ...`) so it can use `useBunSqlite()`. Server-only: `apps/dashboard/lib/db.ts` registers the driver, `lib/data.ts` wraps core. Pages that read the db must stay dynamic (`force-dynamic`) so builds never open the db. shadcn components live in `components/ui`.
- Dashboard conventions:
  - State lives in the URL: `?range=week|month&date=YYYY-MM-DD` (dashboard), `?from=&to=&client=&project=&page=` (`/timers`), `?client=<code|all>&month=YYYY-MM` (`/reports`, `/reports/export` → CSV). Server pages parse them with the zod schemas in `lib/schemas.ts` (`safeParse`; bad input falls back to defaults and shows why), never by hand.
  - Forms use react-hook-form + zod (`zodResolver`, `Controller` + `Field`). Filter/report forms only navigate (`router.push` with the params); future create/edit forms should submit to a server action that re-parses the same schema.
  - Pure logic (no db, no `server-only`) is in `lib/buckets.ts`, `lib/period.ts`, `lib/paginate.ts`, `lib/csv.ts`, `lib/schemas.ts` and has tests in `apps/dashboard/test` (`bun run test` runs them with `TZ=Europe/Berlin`, which the DST cases rely on). Time is local calendar time; chart totals clip entries at midnight/period edges, reports attribute an entry to the month it *started* in.
  - Live updates: `components/auto-refresh.tsx` listens to `GET /api/events` (SSE) and calls `router.refresh()` on `change`; the 30 s interval is only a fallback. `lib/db-watch.ts` (`onDbChange`) polls `getDataVersion()` from `@track/db` (`PRAGMA data_version`, changes when another process such as the CLI commits) through the pure `lib/watcher.ts`; the timer runs only while a tab is connected. Keep `bun:sqlite` behind `@track/db`.
  - Writes go through server actions that call `runAction(schema, input, fn)` (`lib/actions/run.ts`): it re-parses the shared zod schema, runs the core mutation, returns `ActionResult` (`lib/action-result.ts`: `{ ok, data }` or `{ ok: false, error, fieldErrors }`) and `revalidatePath`s the layout. SSE doesn't cover the writing tab (its own connection never sees its `data_version` change), so don't drop the revalidate. Rules live in core, never in an action or form: core throws `TrackError` for user mistakes (CLI: `orFail()` in `lib/ui.ts`; dashboard: turned into `{ ok: false, error }`). Toasts via `sonner` (`<Toaster />` is in the layout).
  - Timer controls: `lib/actions/timer.ts` (`startTimer`, `stopTimer`, `switchTimer`) over core's `startEntry`, `finishEntry` and `switchEntry` (stop + start in one transaction, so a refused start keeps the old timer running). "Start timer" lives in the sidebar footer (`components/start-timer.tsx`, only while idle); Switch and Stop are in the status bar. A forgotten timer asks for the real end time (`datetime-local`, local time, empty = now). Action messages are built on the server (core's `formatDuration` stays out of client bundles).
  - Entry edits: one add/edit dialog for the app lives in the layout (`components/entry-editor.tsx`, `EntryEditorProvider`); rows and buttons open it via `useEntryEditor()` (`components/entry-actions.tsx`: row menu, `AddEntryButton`). `<EntriesTable editable>` adds the menu (not on /reports, which is read-only). Actions are in `lib/actions/entries.ts`; `editEntryAction` saves only changed fields, and the form works in whole minutes (`lib/local-time.ts`), so an unchanged time keeps its seconds. Delete is a soft delete with an Undo toast (`restoreEntry` in core). Form times are local `datetime-local` strings parsed on the server, so the browser and the server must share a time zone (true for this local tool).
  - Client and project management: dialogs live in the layout like the entry one (`components/client-editor.tsx`, `components/project-editor.tsx`, hooks `useClientEditor`/`useProjectEditor`); menus and buttons are in `components/client-actions.tsx` and `components/project-actions.tsx` (edit, archive/restore, delete). Deleting a client or an empty project is an `AlertDialog` that states the consequences. Deleting a project with entries is ONE dialog: "Move the entries to" a project (default: nowhere). With a target, Delete moves them there first (`mergeProjects`, nothing lost, no typing); with no target the entries are deleted too, after typing `delete project`. `deleteProjectAction` takes `{ id, mergeInto, confirm }` and checks the phrase against the real entry count on the server. `track project remove` works the same: it asks where the entries go (or `--merge-into <project>`), and deleting them needs the typed phrase (`--confirm "delete project"`; `--yes` doesn't count). Actions: `lib/actions/clients.ts`, `lib/actions/projects.ts`. The rules are in core and throw `TrackError`: `createClient` (strict; `addClient` still returns an existing client of that name, for "use or create" flows), `updateClient`, `createProject`, `updateProject`, `removeProject` (refuses a project with entries unless `{ withEntries: true }`, which soft-deletes them too; `DELETE_PROJECT_PHRASE` is repeated in `lib/schemas.ts` because that file is bundled into client code, a test keeps them equal), `mergeProjects`. A client page lives at its code and a project page at its key, both of which an edit can change, so the dialogs `router.replace` to the new URL. Form-level server errors clear on the next edit. Directory links (`project link`) are still CLI only.
  - A dev server for this app may already run against the real db (`lsof -i`, check `TRACK_DB`); only one `next dev` per `apps/dashboard`, so to click through writes safely, copy the repo (`cp -cR`) and run it with a temp `TRACK_DB` on another port.
  - Don't run `next build` while a dev server runs in `apps/dashboard` (both write `.next`).
  - UI: shadcn preset `b2pjG2TX1` (luma look, Instrument Sans, Phosphor icons) on **Base UI** primitives (`@base-ui/react`): `components.json` has `style: base-luma`; the `radix-*` styles are the Radix variants. Icons come from `@phosphor-icons/react` (server components import from `@phosphor-icons/react/dist/ssr`). Class merging is shadcn's own `cn` package (`lib/utils.ts` re-exports it), not clsx + tailwind-merge.
  - Base UI has no `asChild`; use the `render` prop (`<Badge render={<Link href=… />}>`). For navigation links prefer `<Link className={buttonVariants({…})}>` over `<Button render={<Link/>}>`, which puts `role="button"` on the anchor. A select needs the `items` prop so the trigger shows labels instead of raw values.
  - Forms use react-hook-form `Controller` + the `Field`, `FieldLabel`, `FieldError` components (there is no `Form` wrapper in the Base UI registry).
  - Add components with `bunx shadcn@latest add <name>` from `apps/dashboard` (it asks before overwriting; `-o` overwrites). Generated files in `components/ui` are excluded from Biome. Re-apply the preset with `bunx shadcn@latest apply --preset b2pjG2TX1`, then check `style` in `components.json` is still `base-luma`: `apply` picked `radix-luma` once.
- Menubar app (`apps/menubar`, Swift 6 toolchain, macOS 14+): the one non-TypeScript app. It has no schema, rules or db access; it only runs `track status|project list|start|switch|stop --json` (`TrackKit/TrackClient.swift`) and renders the result, so every rule stays in core. Targets: `TrackKit` (models, client, formatting, `DatabaseWatcher`; unit tests in `Tests/`, run by `bun run test` via `swift test`, skipped where `swift` is missing) and `TrackMenubar` (AppKit `NSStatusItem` + `NSPopover` hosting SwiftUI views; not `MenuBarExtra`, whose label and clicks were unreliable). The binary is found via `$TRACK_BIN`, then `~/.local/bin/track`, `/opt/homebrew/bin`, `/usr/local/bin`, `PATH`. It refreshes on db file events (the WAL file and directory, debounced; `$TRACK_DB` is honored) with a 15 s fallback, and ticks the elapsed time itself between refreshes. A forgotten timer asks for the end time inline (`stop --at`). When the CLI's `--json` shapes change they must stay additive, and `TrackKitTests` decodes real output. `TRACK_SELFTEST=<file>` makes the app write what the item shows and whether a click opens the popover, then quit (a check that needs no screen access). Set `TRACK_DB` and `TRACK_BIN` in the environment when launching `Track.app/Contents/MacOS/TrackMenubar` to try it against a temp db. The app icon is `Resources/AppIcon.icns`, generated by `swift scripts/make-icon.swift` (commit the result). After a Package.swift target change, delete `apps/menubar/.build` if `swift build` reports a missing target.
- The database file is outside the repo: `$TRACK_DB`, else `~/.local/share/track/track.db` (`dbPath()`).

## Database changes

Edit `packages/db/src/schema.ts`, run `bun run db:generate` (drizzle-kit + embeds the SQL into `src/migrations.generated.ts`, then formats it), commit `drizzle/` and the generated file. Migrations are applied on first `getDb()` via `PRAGMA user_version`, with a backup copy first.

## Conventions

- Prompts wrapped in `guard()`, user errors via `fail()`; anything a prompt asks is also a flag; `-y` accepts defaults.
- A timer running longer than `$TRACK_FORGOTTEN_HOURS` (default 10) counts as forgotten: `status` warns, `stop`/`start`/`switch` ask when work actually ended (`chooseStopTime` in `apps/cli/src/lib/tracking.ts`).
- Stopping a timer shorter than `$TRACK_MIN_SECONDS` (default 60, `0` keeps everything) discards it (soft delete) instead of keeping a stub: `finishEntry`/`minEntryMs` in core, used by `stop` and by `start`/`switch` when they replace a running timer.
- Projects have Jira-style keys `<client code>-<number>` (e.g. `MA-1`; `INT-n` without a client, prefix via `$TRACK_INTERNAL_PREFIX`). The number counts per client, is stored on the project and never reused; the key is derived (`projectKey`/`projectLabel` in core), so renaming a client code changes keys. `-p MA-1` works everywhere a project name does.
- Drizzle relational queries need `.sync()`.
- Times are stored as UTC ISO strings; durations are derived. Sync-ready rows: uuid ids, `updated_at`, soft delete via `deleted_at`.
- Clients have a color from a named palette in core (`CLIENT_COLORS` in `packages/core/src/colors.ts`); `clients.color` stores the name, `clientColorHex` resolves it. New clients get the next unused color (`suggestClientColor`), `client add/edit --color <name>` or a prompt sets it. The CLI paints with `paintClient`/`clientDot` (`apps/cli/src/lib/color.ts`, truecolor, off with `NO_COLOR`); the dashboard gets hex via `lib/data.ts` and shows it with `<Dot>` and in the project chart.
- `track status --json` is the stable integration point for other tools (e.g. a menubar app): `{ running: {key, project, description, startedAt, elapsedMs, forgotten, client: {name, color: hex|null} | null} | null, todayMs }`.
  - Built by `statusSnapshot()` in core (`running` is `null` when idle). Shapes are additive only: add fields, never rename or remove.
  - Also machine-readable: `project list --json` (`[{key, name, client, archived}]`, most recently tracked first, `--all` includes archived) and `start|switch|stop --json`, which print the new status plus `stopped: {key, project, durationMs, discarded}` when a timer ended. They never prompt or print anything else; `start`/`switch` need `-p <key|name>`; `start` refuses to replace a running timer unless `--yes`; `stop --at` takes `HH:mm` (on the day the timer started), `10m ago` or an ISO time. Failures print `{ "error": message }` and exit 1. Tests: `apps/cli/test/json.test.ts` (spawns the CLI against a temp db).
- Tests set `TRACK_DB` to a temp file and register the driver in `test/setup.ts` (bunfig preload); never touch the real database.
- Conventional Commits; formatting is Biome.
