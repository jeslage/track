# track

A personal time-tracking tool. Track your time per project from the terminal, look at it in a dashboard, and keep an eye on the running timer from the macOS menu bar.

- **CLI** (`track`): start, stop and switch timers. The project is detected from the current directory.
- **Dashboard**: a local web app with charts, entries, reports (CSV export), project budgets and client and project management.
- **Menu bar app** (macOS): shows the running timer and lets you start, switch and stop.

Everything works on one local SQLite database. There is no account and no server.

## Installation

### Requirements

- [Bun](https://bun.sh) 1.3 or newer
- macOS, only for the menu bar app (macOS 14+ and the Swift 6 toolchain, i.e. Xcode or the command line tools)

### Install the CLI

```sh
git clone <repo-url> track
cd track
bun install
bun run install-bin      # builds the binary and installs it to ~/.local/bin/track
```

Make sure `~/.local/bin` is on your `PATH`, then check it:

```sh
track status
```

To only build without installing, run `bun run build`, which writes `apps/cli/dist/track`.

### Install the menu bar app (optional, macOS)

Install the CLI first: the app only talks to the `track` binary.

```sh
bun run install-menubar  # builds and installs /Applications/Track.app
```

`bun run build:menubar` builds it to `apps/menubar/dist/Track.app` without installing. The app finds the binary through `$TRACK_BIN`, then `~/.local/bin/track`, `/opt/homebrew/bin`, `/usr/local/bin` and `PATH`.

### Run the dashboard (optional)

The dashboard is not installed as a binary. Start it from the repo:

```sh
bun run dev:dashboard    # http://localhost:3000
```

It reads the same database as the CLI and updates live when the CLI changes something.

### Host the dashboard on a server (Docker / Dokploy)

`docker-compose.yml` runs the dashboard with its SQLite database on a volume (`/data/track.db`).

```sh
docker compose up -d --build     # on any Docker host, then proxy port 3000
```

In Dokploy: create a Compose service from this repo, add a domain pointing at service `dashboard`, port `3000`, and set `TZ` if you are not in `Europe/Berlin`.

Two things to know:

- **No login.** The dashboard has no authentication and can edit and delete data. Put it behind Dokploy's basic auth, Tailscale or a VPN, never on the open internet.
- **It is a separate database.** SQLite is a file, not a server, so the local CLI and menu bar app cannot write to the one on the server. The server dashboard only sees what is created there (it can add and edit entries itself). To use the CLI against it, run `track` on the server, e.g. `docker compose exec dashboard ...`, or copy `track.db` over by hand.

### Updating

```sh
git pull
bun install
bun run install-bin      # and bun run install-menubar if you use it
```

Database migrations run automatically on first use, after a backup copy of the database.

## Usage

```sh
track start "what I'm doing"   # project is detected from git origin / package.json / composer.json
track stop
track switch -p MA-1           # stop the timer and start another project
track status                   # also: --short (for a shell prompt), --json
track log --week
track edit                     # fix an entry
track project list | add | edit | link | unlink | merge | remove
track client list | add | edit | remove
```

Useful flags:

| Flag | Meaning |
| --- | --- |
| `-p, --project` | Project name or key; overrides detection |
| `-c, --client` | Client for a new project |
| `-t, --tag` | Tags, comma separated |
| `--at` | Start or stop time, e.g. `09:30` or `15m ago` |
| `-y, --yes` | Accept defaults, no questions |
| `--json` | Machine-readable output, never prompts |

Every project has a key like `MA-1` (client code plus a number per client). It works anywhere a project name does: `track start -p MA-1`. Projects without a client use `INT-n`.

### Behavior worth knowing

- A timer running longer than `$TRACK_FORGOTTEN_HOURS` hours is treated as forgotten: `status` warns, and `stop`, `start` and `switch` ask when you actually finished.
- Stopping a timer shorter than `$TRACK_MIN_SECONDS` seconds discards it instead of keeping a stub.
- Projects can have a budget (`project add|edit --planned 40`, also `7.5` or `7:30`); the dashboard shows how much is used.
- Clients get a color, used in the terminal, dashboard and menu bar.

## Configuration

All optional, set as environment variables.

| Variable | Default | Purpose |
| --- | --- | --- |
| `TRACK_DB` | `~/.local/share/track/track.db` | Path to the SQLite database |
| `TRACK_FORGOTTEN_HOURS` | `10` | After this many hours a timer counts as forgotten |
| `TRACK_MIN_SECONDS` | `60` | Shorter timers are discarded on stop (`0` keeps everything) |
| `TRACK_INTERNAL_PREFIX` | `INT` | Key prefix for projects without a client |
| `TRACK_BIN` | auto | Path to the `track` binary (menu bar app) |
| `NO_COLOR` | unset | Disable colored output |

## Integrations

`track status --json` is the stable interface for other tools (the menu bar app uses it). `project list --json` and `start|switch|stop --json` are machine-readable too. Shapes only ever get new fields, never renamed or removed ones. See [AGENTS.md](AGENTS.md).

## Development

Bun workspaces + Turborepo:

```
apps/cli/        the `track` binary (citty, @clack/prompts)
apps/dashboard/  Next.js + Tailwind v4 + shadcn/ui (read-only views plus server actions)
apps/menubar/    macOS menu bar app in Swift
packages/core/   logic on top of the db: clients, projects, entries, detection, time
packages/db/     drizzle schema, migrations, SQLite driver
```

```sh
bun run dev <args>       # run the CLI from source, e.g. bun run dev start
bun run test             # tests in every package
bun run typecheck
bun run lint             # bun run format fixes
bun run db:generate      # after editing packages/db/src/schema.ts
```

Tests use a temporary database and never touch your real one. Architecture notes and conventions for contributors and coding agents are in [AGENTS.md](AGENTS.md). Commits follow Conventional Commits; formatting is Biome.

## License

MIT
