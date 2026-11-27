# Plan: time zones

Status: **built** (steps 1 to 6) on `feat/time-zones`; step 7 is this documentation and the review. Follows phase 3 (see [phase-3-teams.md](phase-3-teams.md), [team-sync.md](team-sync.md) risks section). Branch: `feat/time-zones`.

## Goal

Everyone on a team sees correct local times and day boundaries, wherever they and the server are, and team reports give the same monthly totals to everyone.

Today every "day" is computed in the **process's** zone: `startOfDay` and `parseAt` in core (`time.ts`), `clock`, `buckets.ts`, `period.ts`, `csv.ts`, `entries-table.tsx`, and the `datetime-local` forms through `getTimezoneOffset()` in the browser. That is only right when the browser, the server and the person share one zone (true for the local tool, false for a hosted team server: the server runs in UTC, a teammate sits in Berlin, another in New York).

## Rules

- **Storage stays UTC ISO strings.** No migration of entries; nothing in the sync protocol changes (instants are zone-free).
- **Display zone** (per person): used for every time shown, for "today", for the dashboard's week and month views, the chart buckets, the entry forms and the CLI's `log`/`today`/`--at`. Default: the zone of the browser (dashboard) or the device (CLI, menu bar).
- **Organization zone** (one per organization, set by someone with the right): the zone in which **team reports and CSV exports** cut days and months, so a report reads the same for everyone ("an entry belongs to the month it *started* in", in that zone). Default: the server's zone at the moment of the upgrade, so existing reports don't move.
- **Local mode** (no accounts): one person, one machine, so display zone = org zone = the machine's zone unless set in Preferences. Behaviour stays as it is by default.
- A zone is an IANA name (`Europe/Berlin`). An unknown or removed name falls back to the next default and is never an error page.

## Design

### 1. A small pure zone helper (`@track/core/pure`, no imports, `Intl` only)

`packages/core/src/zone.ts`, exported from `pure.ts` so browser code can use it. No new dependency (date-fns stays for the calendar widgets).

- `isZone(name)`, `systemZone()`.
- `parts(zone, instant)` → `{ y, m, d, h, min, s, weekday }` in that zone.
- `zonedInstant(zone, y, m, d, h, min)` → `Date`: wall time to instant. A time that doesn't exist (spring-forward gap) moves forward to the first valid minute; an ambiguous one (fall-back) takes the earlier occurrence.
- `dayKey(zone, instant)` (`YYYY-MM-DD`), `startOfDay(zone, day)`, `addDays(zone, day, n)` (calendar days, so a day may be 23 or 25 hours), `startOfWeek` (Monday), `startOfMonth`.
- `formatClock`, `formatDate` replacing the `toLocale*` calls that read the process zone.

Days become **day keys (strings) plus a zone**, not `Date` objects that mean "local midnight". That is the biggest change: `buckets.ts` and `period.ts` use `Date#getDay()`/`getDate()` today.

### 2. Where the zone is stored

- **Display zone:** a `timezone` column on the `user` table (null = follow the device). Written by our own function and a server action (the Preferences card), **not** through Better Auth's `/update-user`, whose input we have hardened. In local mode: `meta` key `display.zone`.
- **Organization zone:** a `timezone` column on `organization` (our own table code in `packages/auth/src/org.ts`; `ensureOrganization` fills it from the server's zone). Changing it needs a permission (`org:update`, owner and admin; added to the matrix in `packages/core/test/actor.test.ts`).
- Migration: `bun run db:generate`; both columns nullable, so old databases and old clients keep working.
- `/me` gets additive `timezone` and `orgTimezone`, so a device can learn them after a sync (additive only, `@track/sync` type test updated).

### 3. Core and CLI

- `startOfDay`, `parseAt`, `clock`, `statusSnapshot` (`todayMs`), `entriesBetween` callers take a zone argument (default `systemZone()`, so every current call keeps working).
- CLI: `log`, `today`, `stop --at`, pickers use the zone from a resolver: `$TRACK_TZ`, else `track config timezone <zone>` (stored in `meta`), else the device. `status --json` and the menu bar then agree with the CLI because `todayMs` is computed in core. No Swift change expected; check that the menu bar only formats elapsed time.

### 4. Dashboard (server)

- `Session` gains `timezone` (display zone) and `orgTimezone`. Without a stored display zone the dashboard needs the browser's: a tiny client component sets a `tz` cookie on first visit and refreshes once; the server reads it (validated by `isZone`). Local mode uses the machine's zone with no cookie.
- Pages and `lib/data.ts` take the zone: personal views (dashboard buckets, today, recent, entries list) use the display zone; `getReport` and `/reports/export` use the org zone. The report page says "Months follow Europe/Berlin" with the zone in the header.
- `lib/schemas.ts` date params (`?date=`, `?from=`, `?to=`, `?month=`) stay `YYYY-MM-DD`/`YYYY-MM` strings and are interpreted in the zone.

### 5. Dashboard (forms)

- `entry-editor`, `timer-dialog`, `stop-timer-button`: the `datetime-local` value is wall time **in the display zone**. The server action parses it with `zonedInstant(zone, …)` and `toLocalInput` becomes `toZonedInput(zone, iso)`. This removes the "browser and server must share a zone" rule from AGENTS.md. The editor shows the zone name next to the time fields.

### 6. Settings UI

- A **Preferences** page in Settings (shown in local mode too, as `settings.md` planned): display zone (searchable list from `Intl.supportedValuesOf("timeZone")`, plus "Use my browser's zone").
- **Organization zone** card for people with `org:update` (Members page or Settings, accounts mode only). Warns that changing it moves entries between report months.

### 7. Mail and other date text

Invitation expiry and the notice mail use a date; format them in the org zone (the recipient's zone is unknown).

## Steps, each a commit on `feat/time-zones`, gated on the full suite

1. Zone helper in core plus tests (pure, no db).
2. Core and CLI take a zone; `TRACK_TZ` and `config timezone`.
3. Schema, org zone and user zone, permission, `/me` fields.
4. Dashboard server: session zone, cookie, `buckets`/`period`/`data`/`csv`/reports on day keys.
5. Forms and dialogs on the display zone.
6. Preferences and organization zone UI.
7. Docs (AGENTS.md conventions, README), an independent read-only review of DST and the report cut-off, final pass.

## Tests

- Helper cases in `Europe/Berlin`, `America/New_York`, `Asia/Kolkata` (+5:30), `Pacific/Auckland` (+13 in summer), `Australia/Lord_Howe` (30-minute DST): gap, overlap, 23 and 25 hour days, month and week edges, year boundary.
- Dashboard tests stop depending on `TZ=Europe/Berlin` in `package.json`: run the suite under two different process zones (e.g. `TZ=UTC` and `TZ=Asia/Tokyo`) and expect identical output for an explicit zone. Prove it bites by temporarily reading the process zone again.
- A report test: one entry at 23:30 New York time on 31 January belongs to January for an org in New York and to February for an org in Berlin; two members in different display zones see the same report.
- Action tests: an entry created from a form in Tokyo and in New York lands on the right instant.

## Risks

- **Day keys everywhere** is a wide refactor of the dashboard's pure files; the existing buckets and period tests are the safety net, so port them first.
- **Chart totals clip at midnight**: on DST days a day is 23 or 25 hours; the clip must use zoned midnights.
- **Changing a zone re-buckets history** (instants don't move, only the cut lines); intended, and the org-zone card says so.
- `Intl` zone data differs slightly between Bun and browsers on very new rules; acceptable, and the helper is the single place to fix.

## Out of scope

Per-project zones, week start other than Monday, 12-hour clocks and locale-specific formats (the UI stays `en-GB`), translating the UI.

## Decisions

1. Reports follow one organization zone (no picker on the report page).
2. The CLI uses the device zone by default; `track config timezone <zone>` (or `$TRACK_TZ`) overrides it.
