# Self-hosting track

A track server is one container: the dashboard (with a login) and the sync API your devices use, with the SQLite
database on a volume. This page covers running it, putting it on the internet, backing it up and upgrading it. The
design and the security rules behind it are in [plans/team-sync.md](plans/team-sync.md) and
[AGENTS.md](../AGENTS.md).

## What you need

- A machine with Docker and Docker Compose, and a domain name pointing at it.
- A reverse proxy that does HTTPS (Dokploy and Traefik do it for you; Caddy and nginx work too). Don't expose the
  container's port to the internet directly: logins and bearer tokens must not travel unencrypted.
- Optionally an SMTP account, for invitation and password-reset mail.

## Plain Docker Compose

```sh
git clone https://github.com/jeslage/track.git && cd track
cp .env.example .env
$EDITOR .env                  # BETTER_AUTH_SECRET (openssl rand -hex 32) and BETTER_AUTH_URL (https://track.example.com)
docker compose up -d          # pulls ghcr.io/jeslage/track; add --build to build this checkout instead
docker compose logs track     # the setup code for the first account is printed here
```

The service listens on port 3000 inside the container and is published on `127.0.0.1:3000` of the host (change it with
`TRACK_PORT`), so a proxy on the same machine can reach it and nobody else can. Point your proxy at that address.

Open `BETTER_AUTH_URL`, create the first account (the **owner**) with the setup code from the log, then on each machine:

```sh
track login https://track.example.com
```

Nobody else can register: the owner invites people from **Members** (see [Teams](../README.md#teams)).

Check it from outside: `curl -i https://track.example.com/api/v1/me` must answer `401`, not a proxy error page.

### The shared-token mode

`docker-compose.token.yml` is the simple alternative: one shared secret, one user, no accounts, no dashboard login. It
is for one person with several devices. Use `docker compose -f docker-compose.token.yml up -d --build`; see the
comments in that file. Don't mix the two: setting both `TRACK_SERVER_TOKEN` and `BETTER_AUTH_SECRET` stops the server.

### The new web app (preview)

`docker-compose.spa.yml` runs the web app of `apps/ui` instead of the Next dashboard: the same sign-in, your time
(dashboard, entries, projects, clients, reports) and the same sync API, served by the track server itself. Build and
start it with `docker compose -f docker-compose.spa.yml up -d --build`; it uses the same `.env` and the same data volume
layout. It has the team pages too: Members (invite by address or link, roles), one person's access to clients and projects, the Team tab of a project or client, Settings > Account (name, mailed password link), Devices and the organization time zone.
It is not published as an image yet. Settings are per person, so switching between the two images keeps everyone's
language, theme and layout (they live on the account either way).

## Dokploy

1. Create a **Compose** service from this repository (or paste `docker-compose.yml`).
2. Under Environment set `BETTER_AUTH_SECRET` and `BETTER_AUTH_URL` (with `https://`), and optionally `TZ`,
   `TRACK_SMTP_URL`, `TRACK_MAIL_FROM`. `TRACK_TRUSTED_PROXIES` stays `1`: Traefik is one proxy.
3. Under Domains add your domain for service `track`, port `3000`, with HTTPS.
4. Deploy, read the setup code in the service's logs, and create the owner account.

## Settings that matter

Every variable is listed in the README's [Configuration](../README.md#configuration) table. For a server:

| Variable | What it does |
| --- | --- |
| `BETTER_AUTH_SECRET` | Signs cookies and tokens. At least 32 random characters. **Keep it**: changing it logs everybody out. |
| `BETTER_AUTH_URL` | The public address. Cookies are `Secure` when it starts with `https://`; links in mail use it. |
| `TRACK_TRUSTED_PROXIES` | How many proxies stand in front. With `1` the client's address is the one your proxy appended to `x-forwarded-for`. With `0` (or unset) no address is believed and the login's rate limit is **one bucket for everyone**, so anybody can use it up and lock the owner out. |
| `TRACK_TRUSTED_ORIGINS` | More addresses that may call the login endpoints, comma separated. Rarely needed. |
| `TRACK_SIDEBAR_TITLE` | The name at the top of the sidebar and in tab titles. Default: `track`. |
| `TRACK_SMTP_URL`, `TRACK_MAIL_FROM` | Mail. Both or neither: one without the other stops the server at startup. |
| `TZ` | The server's time zone (people and the organization have their own; see Settings). |

## Backing up

Everything is in one SQLite file on the `track-data` volume. The image has a backup command that takes a consistent
copy while the server runs (`VACUUM INTO`), puts it in `/data/backups/track-YYYYMMDD-HHMMSS.db` (UTC) and deletes the
oldest copies beyond the newest 14:

```sh
docker compose exec track bun /app/packages/server/src/backup.ts            # --keep <n> (0 keeps all), --dir <folder>
docker compose cp track:/data/backups ./track-backups                        # fetch them
```

`TRACK_BACKUP_DIR` changes the default folder. From a source checkout: `bun run server:backup`.

Copies on the same volume protect you against a bad upgrade or a deleted row, **not** against losing the machine. Get
them off it too (see below), and try restoring one now and then: stop the service, put the file at `/data/track.db` on
the volume (and remove `track.db-wal` and `track.db-shm`), start it again.

### On a schedule in Dokploy

1. Open the Compose service, go to **Schedules** and create one. (Field names may differ a little between Dokploy
   versions.)
2. Type **Compose**, service name `track`, shell `sh`, cron `0 3 * * *` (every night at 03:00 server time).
3. Command: `bun /app/packages/server/src/backup.ts --keep 14`
4. Run it once by hand from the same page and look at the log for `Backup written to /data/backups/...`.

The command runs inside the container as the `bun` user with the container's environment, so `TRACK_DB` is already set
and `/data` is writable. Use `--keep 30` or more if you want a longer history; each copy is about the size of the database.

**Off the machine:** Dokploy's volume backups (Volume Backups on the service, to an S3-compatible destination) can
back up `track-data`. That volume also holds the live `track.db`, whose copy may be inconsistent (WAL mode), but the
`backups/` folder in it is always complete, and that is the part to restore from. Alternatively pull the folder with
`rsync` or `scp` from the host's volume path (`docker volume inspect <project>_track-data`).

Don't copy `track.db` alone while the server is running: in WAL mode some of the data may still be in `track.db-wal`.
A snapshot of the whole volume is fine as long as it takes all three files at once.

Session tokens are stored hashed, so a backup doesn't contain working logins. It does contain everything else (people,
emails, time), so protect it like the server.

## Upgrading

```sh
docker compose pull && docker compose up -d
```

Pin a version in `.env` (`TRACK_VERSION=0.3.0`) if you don't want to follow `latest`. On the first start of a new
version the database is migrated in place, after a copy of the old one is written next to it as `track.db.bak-v<N>`:
that copy is your way back (stop, put it at `track.db`, run the old image). Remove old copies when you no longer need
them. Take a backup (above) before upgrading anyway.

Devices and server must speak the same sync protocol: a device that is too old for the server (or the other way
round) says so and asks you to update; nothing is lost. For a release that changes the protocol, update the server
first. See [compatibility.md](compatibility.md).

If you ran an earlier image as `root`: the image now runs as the user `bun` (uid 1000). A volume that was written by
root must be handed over once:
`docker compose run --rm --user root track chown -R bun:bun /data`.

## Security notes

- Run it behind HTTPS only, and keep `BETTER_AUTH_URL` on `https://`.
- Keep the secret out of version control (`.env` is ignored by git) and back it up separately from the database.
- The owner's way back from a lost password without mail: the person running the server makes a link with
  `docker compose exec track bun /app/packages/server/src/reset-password.ts you@example.com`.
- Each device is a login you can see and end under **Settings > Devices**. A device's token can only sync, sign out
  and say who it is.
- The container runs as an unprivileged user and has a health check (`/api/v1/me` answering below 500).
- Report vulnerabilities privately, see [SECURITY.md](../SECURITY.md).
