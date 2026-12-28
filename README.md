# track

A personal time-tracking tool. Track your time per project from the terminal, look at it in a dashboard, and keep an eye on the running timer from the macOS menu bar. Optionally sync several devices through a small server you host yourself.

- **CLI** (`track`): start, stop and switch timers. The project is detected from the current directory.
- **Dashboard**: a local web app with charts, entries, reports (CSV export), project budgets and client and project management.
- **Menu bar app** (macOS): shows the running timer and lets you start, switch and stop.

Everything works on a local SQLite database. There is no account and no server unless you want [sync](#sync-across-devices).

## Installation

### Install the CLI

macOS and Linux, Intel and ARM. One file, nothing else to install:

```sh
curl -fsSL https://github.com/jeslage/track/releases/latest/download/install.sh | sh
```

It downloads the release file for your machine, checks it against the release's `SHA256SUMS`, and puts it in `~/.local/bin/track` (set `TRACK_INSTALL_DIR` to put it elsewhere). Make sure `~/.local/bin` is on your `PATH`, then check it:

```sh
track --version
track status
```

Pin a release with `TRACK_VERSION`, e.g. `curl -fsSL … | TRACK_VERSION=0.3.0 sh`. Prefer to look before you run? Download `install.sh` from the [latest release](https://github.com/jeslage/track/releases/latest), read it (it is short), and run it with `sh install.sh`; or download `track-<os>-<arch>` and `SHA256SUMS` from the release yourself and check it with `grep track-darwin-arm64 SHA256SUMS | shasum -a 256 -c -` (`sha256sum -c -` on Linux).

### Updating

```sh
track update --check     # is there a newer release?
track update             # install it (also: track update --version 0.3.0)
```

`track update` does what the install script does: it downloads the release file, checks its checksum, and replaces the binary only if everything matches. Database migrations run automatically on first use of a new version, after a backup copy of the database.

### Build from source

Needs [Bun](https://bun.sh) 1.3 or newer (and, for the menu bar app, macOS 14+ with the Swift 6 toolchain: Xcode or the command line tools).

```sh
git clone https://github.com/jeslage/track.git
cd track
bun install
bun run install-bin      # builds the binary and installs it to ~/.local/bin/track
```

`bun run build` only builds (to `apps/cli/dist/track`); `bun run --cwd apps/cli build:release` builds every release file. To update a source install: `git pull`, `bun install`, `bun run install-bin` (and `bun run install-menubar`).

### Install the menu bar app (optional, macOS)

Install the CLI first: the app only talks to the `track` binary. There is no download for the app yet (it isn't signed): build it from a clone of the repository, see [Build from source](#build-from-source).

```sh
bun run install-menubar  # builds and installs /Applications/Track.app
```

On macOS the packaged desktop app (`bun run --cwd apps/desktop dist`) already contains the menu bar app: it keeps running when you close the dashboard window and opens it again from its menu ("Open dashboard", or ⌘⇧D). This standalone install is for using the menu bar without the desktop app.

`bun run build:menubar` builds it to `apps/menubar/dist/Track.app` without installing. The app finds the binary through `$TRACK_BIN`, then `~/.local/bin/track`, `/opt/homebrew/bin`, `/usr/local/bin` and `PATH`.

### The desktop app and the web app

The dashboard is one app (`apps/ui`) in two shapes. The **desktop app** (Electron, `apps/desktop`) keeps your time in a local database, shared with the CLI, and works offline:

```sh
bun run --cwd apps/desktop start # builds and launches the app, on your real local database
```

The **web app** is served by the track server (with accounts) and is what you open in a browser on a hosted server:

```sh
bun run dev:web                  # http://localhost:3100: builds the web app, runs the server in accounts mode on a throwaway database
```

Both read the same data as the CLI and update live when it changes something.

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
track login <url> | sync | whoami | logout   # sync across devices, see below
```

Useful flags:

| Flag | Meaning |
| --- | --- |
| `-p, --project` | Project name or key; overrides detection |
| `-c, --client` | Client for a new project |
| `--at` | Start or stop time, e.g. `09:30` or `15m ago` |
| `-y, --yes` | Accept defaults, no questions |
| `--json` | Machine-readable output, never prompts |

Every project has a key like `MA-1` (client code plus a number per client). It works anywhere a project name does: `track start -p MA-1`. Projects without a client use `INT-n`.

### Behavior worth knowing

- A timer running longer than `$TRACK_FORGOTTEN_HOURS` hours is treated as forgotten: `status` warns, and `stop`, `start` and `switch` ask when you actually finished.
- Stopping a timer shorter than `$TRACK_MIN_SECONDS` seconds discards it instead of keeping a stub.
- Projects can have a budget (`project add|edit --planned 40`, also `7.5` or `7:30`); the dashboard shows how much is used.
- Clients get a color, used in the terminal, dashboard and menu bar.

## Sync across devices

Your timers live in a local database on each machine and work offline. If you track on more than one machine, or want a copy on a server, run a track server and log in to it: every device then keeps the same clients, projects and entries.

A server is for **one person** (several devices) or, with accounts, for a **team**: see [Teams](#teams) below. Plans: [docs/plans/team-sync.md](docs/plans/team-sync.md).

### Two ways to run a server

- **With an account (recommended).** Set `BETTER_AUTH_SECRET` (`openssl rand -hex 32`) and `BETTER_AUTH_URL` (the address people reach it at) on the server. Now the web app needs a login: the first visit creates **your** account (the owner; nobody else can register afterwards), and every page, export and live update needs that login. On a server other people can reach (any address but localhost), creating that first account needs a **setup code** that the server prints in its log when it starts (or the `TRACK_SETUP_CODE` you set), so a stranger who finds a fresh server can't take it over. Each machine then logs in through the browser (`track login`, below) and gets its own login that you can see and end under **Devices**.
- **With a shared token (simple).** Set `TRACK_SERVER_TOKEN` instead. One secret, one user, no browser step; `docker-compose.token.yml` runs it. There is no web app in this mode.

Setting both is refused at startup. Behind a reverse proxy, also set `TRACK_TRUSTED_PROXIES` (how many proxies there are, usually `1`), or `TRACK_TRUSTED_IP_HEADER` to the header your proxy puts the client's address in (it must **overwrite** that header, not append to what the client sent). Without it no address is believed, so the login's rate limit (5 sign-in or sign-up attempts a minute) and the password-reset limits are shared by everyone: they can't be walked around, but anyone can use them up (a server others can reach says so in its log at startup).

```sh
bun run --cwd apps/ui build:web
BETTER_AUTH_SECRET=$(openssl rand -hex 32) BETTER_AUTH_URL=https://track.example.com bun packages/server/src/serve.ts
```

`serve.ts` is the server: with accounts it serves the web app (from `apps/ui/dist-web`, or `TRACK_WEB_DIR`), the login endpoints at `/api/auth` and the sync API; with `TRACK_SERVER_TOKEN` it is the sync API alone.

### Teams

With accounts, the first account is the **owner** and the server has one organization. Others join by **invitation**: the owner (or an admin) opens **Members**, enters an email and a role, and gets a link that works once, for that email address, for 7 days. With [mail](#mail) set up the server emails it to them (and the Members page can send it again); without it, copy the link and send it yourself. A person who forgets their password uses **Forgot password?** on the sign-in page (needs [mail](#mail)): they get a link that works once and for an hour, and choosing a new password signs them out everywhere, the terminal included. Without mail the person who runs the server can make the same link by hand: `bun run server:reset-password ann@example.com` (in the server's environment: `TRACK_DB`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`; in development set the same variables and run `bun packages/server/src/reset-password.ts ann@example.com`) prints the link to send them. That is also the way back for an owner who lost their password.

| Role | May |
| --- | --- |
| Owner | everything, including inviting admins, changing roles and removing people |
| Admin | everything except managing members; invites members; sees everyone's time |
| Member | track time on the clients and projects they are assigned to; sees only their own entries |

What a member may do beyond that comes from being a **lead**: a lead of a client may create projects for it, and a lead of a client or project may edit it, assign people and see everyone's time there. Whoever creates a project leads it. Owners and admins set a person's access for all clients and projects at once on the person's page (**Members**, then the name); a client's lead can add people on the client's **Team** tab, and anyone allowed to can use a project's **Team** tab. Everyone's own timer and entries are private to them; budgets and totals across people are shown only to those who may read everyone's time on that project. A device syncs only the projects its person works on, and a removed person's devices stop at once. `track` follows the role the server last reported (`track whoami` shows it): a member can't create clients or projects from the terminal (it says so), and nobody can track on a project they were taken off, though the history stays. A database belongs to one account: `track login` as someone else needs `track logout --reset` first.

### Your account

**Settings** (sidebar, on a server with accounts) has your **Account** and your **Devices**, each section in its own card. On Account you can change your display name (what the team sees on entries, in the Members page and in invitation mails). **Your password is changed with a link we email you**: the button sends it to your address (and tells you if one went out in the last two minutes, or if the mail couldn't be sent), you choose the new password on the page it opens, and doing so signs you out everywhere, this browser and every machine that ran `track login` (they say "login revoked" until you log in again). There is deliberately no "current password" form, so a hijacked session can't change the password: it would also need your mailbox. A server without [mail](#mail) can't do this from Settings; whoever runs it makes you a link with `bun run server:reset-password`. On Devices you can log out one device or **all other devices**. Your email address and role are not editable here: the owner sets the role, and a new email address means being removed and invited again.

### Mail

Set `TRACK_SMTP_URL` (e.g. `smtps://user:password@smtp.example.com:465`, or `smtp://host:587` to upgrade with STARTTLS) and `TRACK_MAIL_FROM` (e.g. `track <track@example.com>`) on the server with accounts, and it sends mail; with neither set it sends none and everything works as before. A typo (one without the other, or something that isn't an address) stops the server at startup, so mail never turns itself off quietly. Two kinds of mail go out. **Invitations:** creating one on the Members page mails the link to that address (and Resend sends it again); the link is still shown to copy if the mail fails or you'd rather send it yourself; one person can send 20 invitation mails an hour. **Password reset:** the sign-in page gets a *Forgot password?* link; the mailed link works once and for an hour, it asks for a new password, and it ends every login of that person (browsers and `track login` devices). Asking always gets the same answer whether or not the address has an account, and an address gets at most one reset mail every two minutes. The links in mails always use `BETTER_AUTH_URL`. Whether the mail arrives (a sender your provider allows, SPF and DKIM) is up to your SMTP provider. For trying it out locally, see Mailpit under [Development](#development).

### Run a server in Docker (Dokploy)

`docker-compose.yml` runs the web app with accounts and the sync API in one container, with the database on a volume. The image is `ghcr.io/jeslage/track`.

```sh
cp .env.example .env     # set BETTER_AUTH_SECRET (openssl rand -hex 32) and BETTER_AUTH_URL (https://track.example.com)
docker compose up -d     # add --build to build this checkout
docker compose logs track   # the setup code for creating the first account
```

Put it behind a reverse proxy that does HTTPS and leave `TRACK_TRUSTED_PROXIES` at `1`. In Dokploy: create a Compose service from this repo, set the same variables, and add a domain for service `track`, port `3000`. Then check it: `curl https://your-domain/api/v1/me` must answer `401`. Backups, upgrades, the settings and the security notes are in [docs/self-hosting.md](docs/self-hosting.md).

`docker-compose.token.yml` is the simple shared-token mode (one person, several devices, no browser login and no web app: it is the API alone). Without Docker, `bun packages/server/src/serve.ts` runs the sync API alone (set `TRACK_SERVER_TOKEN` or the accounts variables, `TRACK_DB`, `PORT`).

### Connect a device

```sh
track login https://your-domain      # accounts: shows a code, you approve it in the browser; token mode: asks for the token. Then it uploads and downloads everything
track whoami                         # which server, last sync, how much is waiting
track sync                           # sync now (also: --json)
track logout                         # stop syncing and end this device's login; --reset also forgets the server
```

With accounts, `track login` prints a code and the address to open (it opens that page in your browser where it can). **Type the code your terminal shows** into the page (a plain page of its own, just the code field): the login is approved as soon as the last character is in, and the terminal carries on by itself. The code is never filled in from a link, so nobody can send you a link that approves their machine. To refuse a login, just don't enter its code; it expires. An `http://` address (other than this machine) gets a warning: the login would travel unencrypted. Each login is a device named after the machine, valid for about 180 days and renewed while you use it. End one any time under **Devices** in the dashboard (the machine then says its login was revoked, in `track status` and `track whoami`, and stops trying until you log in again). `--token` still works for token servers.

After `login` the CLI (and so the menu bar app, which asks it) keeps in step with the server on its own, so a timer you start in the dashboard is there on every machine and the other way round. There are two modes, chosen per machine with `track config sync online|local`:

- **`online`** (the default): a command first pulls what changed elsewhere (a read that follows a sync within 5 seconds skips it, so a shell prompt calling `track status --short` stays fast), and a command that changes something sends it before it returns. The menu bar refreshes through `track status`, so a dashboard change reaches it within its 15 second refresh. If the server can't be reached the command works on the local copy, says so once on stderr (never in `--json` output) and stays local for 30 seconds; the change goes out with the next sync.
- **`local`**: commands only touch the local database, and a background sync (without waiting or printing) follows each change.

`TRACK_SYNC_MODE=online|local` overrides the setting, and `TRACK_AUTO_SYNC=0` turns all automatic syncing off (run `track sync` yourself). Not logged in, everything is local.

### What to expect

- **Existing data is uploaded on the first sync.** The server numbers projects, so a project may get a different number than it had (`MA-1` can become `MA-3` if the server already has an `MA-1`). Projects and clients that already exist on the server (same name, code or git remote) are matched, not duplicated.
- **Edits to one entry on two devices:** the newer edit wins. A delete beats an older edit.
- **Two timers at once:** if you start a timer on two devices while offline, the later start wins and the other is ended when it started. The device whose timer was ended says so on its next sync.
- **A time from the future** (a wrong clock) is treated as "now" by the server, so it can't win every later edit.
- **A clock that runs behind** loses: edits are compared by time, so a device whose clock is wrong by hours can have an edit to an entry discarded in favor of an older one from a correct clock. Keep clocks on automatic time.
- **Pending edits are never overwritten** by a sync: if you edit a project, client or entry while a sync is running, your edit stays and goes out next time.
- **Switching servers:** a database is linked to one server. To move it, `track logout --reset`, then `track login` to the new one; everything is uploaded again.
- **Back up** the volume (or `track.db`); it is the whole database. A copy made while the server runs is safe with `sqlite3 track.db ".backup copy.db"`.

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
| `TRACK_CONFIG` | `~/.config/track/server.json` | Where `track login` keeps the server address and token (readable only by you) |
| `TRACK_AUTO_SYNC` | on | `0` turns off all automatic syncing (online mode and the background sync) |
| `TRACK_SYNC_MODE` | stored setting, else `online` | `online` or `local`, over `track config sync` |
| `TRACK_TZ` | stored setting, else the computer's | Time zone for "today", `log` and the times you type, e.g. `Europe/Berlin`; over `track config timezone` |
| `BETTER_AUTH_SECRET` | unset | **Server with accounts:** at least 32 random characters. Turns accounts on |
| `BETTER_AUTH_URL` | unset | **Server with accounts:** the public address, e.g. `https://track.example.com` |
| `TRACK_TRUSTED_PROXIES` | unset | **Server with accounts:** how many reverse proxies stand in front (usually `1`). The client's address is then the one the outermost proxy appended to `x-forwarded-for`, so rate limits can't be dodged by writing your own header |
| `TRACK_TRUSTED_IP_HEADER` | unset | **Server with accounts:** the header your reverse proxy sets to the client's address |
| `TRACK_TRUSTED_ORIGINS` | unset | **Server with accounts:** more addresses allowed to call the login endpoints, comma separated |
| `TRACK_SETUP_CODE` | random | **Server with accounts:** the code the first account needs on a server others can reach (otherwise a random one is printed in the log) |
| `TRACK_SMTP_URL` | unset | **Server with accounts:** the SMTP server for mail, e.g. `smtps://user:pass@smtp.example.com:465` (needs `TRACK_MAIL_FROM` too; mail is off without both) |
| `TRACK_MAIL_FROM` | unset | **Server with accounts:** the sender, e.g. `track <track@example.com>` |
| `TRACK_RELEASE_BASE` | GitHub releases of this project | Where `track update` and `install.sh` look for releases (a mirror) |
| `TRACK_NO_BROWSER` | unset | `1`: `track login` only prints the address, it doesn't open a browser |
| `TRACK_SERVER_TOKEN` | unset | **Server, simple mode:** the shared secret (at least 16 characters). Setting it makes a process a sync server |
| `TRACK_SERVER_USER` | `owner` | **Server:** the name the server's one user goes by |
| `TRACK_SERVER_ORG` | none | **Server:** organization id, reserved for teams |
| `PORT` | `3100` | **Headless server:** the port (`0` picks a free one) |

Times are stored in UTC and shown in a time zone. In the terminal that is the computer's, or the one you set with `track config timezone Europe/Berlin` (`system` goes back). In the dashboard it is yours (Settings > Preferences, automatic follows the browser). On a team server the owner or an admin also sets the organization's zone there: reports and CSV exports cut days and months in it, so everyone sees the same monthly totals.

## Integrations

`track status --json` is the stable interface for other tools (the menu bar app uses it); it includes `sync: { linked, lastSyncedAt, pending, authFailed }`. `project list --json` and `start|switch|stop --json` are machine-readable too. Shapes only ever get new fields, never renamed or removed ones. See [AGENTS.md](AGENTS.md).

## Development

Bun workspaces + Turborepo:

```
apps/cli/        the `track` binary (citty, @clack/prompts)
apps/ui/         the dashboard: Vite + React SPA (TanStack Router/Query, Tailwind v4, shadcn/ui), desktop and web
apps/desktop/    Electron shell around it (tray, shortcut, local database, sync)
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
bun run dev:mail         # Mailpit in Docker: catches mail at http://localhost:8125 (SMTP on localhost:1125)
bun run mail:preview     # the email templates in a browser, http://localhost:3030
```

For mail while developing, start Mailpit and put `TRACK_SMTP_URL=smtp://localhost:1125` and `TRACK_MAIL_FROM=track <track@localhost>` in the environment of `bun run dev:web`. The ports are not Mailpit's usual 1025 and 8025 on purpose (DDEV and MailHog hold those); `MAILPIT_SMTP_PORT` and `MAILPIT_UI_PORT` move them. It listens on localhost only.

Tests use a temporary database and never touch your real one. Architecture notes and conventions for contributors and coding agents are in [AGENTS.md](AGENTS.md). Commits follow Conventional Commits; formatting is Biome.

## License

[MIT](LICENSE)
