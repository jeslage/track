# TrackApi: the contract between the UI and the data

Part of the local-first app (branch `feat/local-first-app`). The UI never touches core or the db: it calls `TrackApi`.
Two transports implement the same contract: **local** (Electron main process, in-process through IPC) and **http** (the
web build, `POST /api/rpc/<method>` on the server). The Next dashboard stays a consumer during the migration.

## Principles

- A method is `(input) => result`. Who asks (actor), their zone and language come from the **transport context**
  (session on the server, the local user on the desktop), never from the input.
- Results are **data**, not text. Today's actions return `{ message }` built with next-intl (`t("entries.added", ...)`);
  the contract returns what the message was built from (`{ durationMs, project }`) and the UI words it.
- Errors: `{ ok: false, error: { code, params, message }, fieldErrors }` from `TrackError` (`code` + `params` already
  exist); validation uses the shared zod schemas (messages stay keys).
- Everything serialisable as JSON: instants are ISO strings (inputs such as `now`, `range` too).
- Two groups: **personal** (both transports) and **team** (http only, see below).

## Where the code goes

```
packages/shared/ (@track/shared, done)  pure and browser-safe: buckets, period, sort, paginate, timeline, widget-stats, locales,
                 themes, dashboard-layout, schemas (zod); entry-sort and widget-samples follow with the data types
packages/api/
  src/queries/   what lib/data.ts does today, with `ctx` ({ actor, zone }) instead of `actor` + `zone` arguments
  src/commands/  the core call of every action, minus runAction/next-intl, returning data
  src/contract.ts  method map: name -> { input schema, output type, group }
  src/local.ts   createLocalApi(ctx)      src/http.ts  createHttpApi(baseUrl)      src/rpc.ts  Request -> Response handler
```

Dependency direction stays `apps -> api -> core -> db`; `@track/shared` is browser-safe (imports only `@track/core/pure` and zod, enforced by a test).

## Inventory (from `apps/dashboard/lib/data.ts` and `lib/actions/*`)

**Queries, personal** (data.ts): `getRunningTimers`, `getPeriodStats`, `getEntries`, `getClientTree`, `getProjects`,
`getSchedule`, `getProjectDetail`, `getClientDetail`, `getHistory`, `getFilterOptions`, `getReport`,
`getTrackableProjects`, `getRecentProjects`, `getPinnedProjects`, `getRunningUsage`, `getLastTracked`,
`getClientChoices`, `getClientPalette`, `getMergeTargets`, `getSearchIndex`, `getDailyTotals`, `getTodayEntries`,
`getLatestEntries`, `getBudgetProjects`, `getCapabilities`.
**Commands, personal**: timer (`startTimer`, `stopTimer`, `switchTimer`, `setTimerDescription`, `shiftTimerStart`,
`resumeLastTimer`), entries (`addEntry`, `editEntry`, `deleteEntry`, `restoreEntry`), clients (`create`, `update`,
`delete`), projects (`create`, `update`, `archive`, `delete` incl. merge), `togglePin`, preferences (`setDisplayZone`,
`setTheme`, `setLocale`, `saveDashboard`, `resetDashboard`).
**New for the desktop** (not in the dashboard today): `sync.status/now`, `login` (device flow), `logout`, `profile.*`.
**Team, http only**: `getMembersView`, member-access view, `invite`, `resendInvitation`, `cancelInvitation`,
`changeRole`, `removeMember`, `assignProject/Client`, `unassign*`, `setAssignments`, `getClientTeamView`, project team
card, devices (`revokeDevice`, `revokeOthers`), `setOrganizationZone`, `emailPasswordLink`.
**Not API** (stay in the web shell): sign-in/out, forgot/reset password, invite sign-up, device approval pages, the CSV
export route (becomes a `getReportCsv` query so both builds can save it).

## Migration order (the Next dashboard keeps working at every step)

1. (Done) Move the pure libs into `packages/shared` with re-export stubs in `apps/dashboard/lib` (tsc and the existing
   two-zone tests are the safety net).
2. Move `lib/data.ts` to `packages/api/src/queries` taking `ctx`; the dashboard calls it with the session's context.
3. Move each action's core call into `src/commands` returning data; the dashboard action = `runAction` + wording.
4. Write `contract.ts` (zod in/out), `createLocalApi`, `rpc.ts` + `createHttpApi`.
5. Contract tests: one suite, run against both transports (local direct, http through the Hono app) on Node and Bun.

## Status

Done: 1 (`@track/shared`), 2 (`@track/api` queries), 3 for timer, entries, clients and projects (data-only commands,
coded `TrackError`s). Step 4 is in: `packages/api/src/methods.ts` is the registry (name -> input schema + `run(input, ctx)`),
`TrackApi` is derived from it (`api.entries.add(input)`), `createLocalApi(ctx)` is the in-process transport,
`createRpcHandler(resolve)` serves `POST /api/rpc/<group.name>` (envelope `{ ok, data }` / `{ ok: false, message, code,
params, fieldErrors }`; HTTP status only for transport problems) and `createRpcClient` (in `@track/shared`, a proxy that
needs only the method names) is the HTTP client. Failures reject with `ApiError` on both. `test/contract.test.ts` runs
one suite against both. Still to do: pins and preferences (per-person storage), `sync.*`/`login`/`profile.*`, the team
group (HTTP only), `getReportCsv`, mounting the handler in the server (Hono) and in Electron's main process.

Mounted: `packages/server/src/rpc.ts` (`accountsRpc`: session cookie only, same-origin and JSON bodies only; `tokenRpc`)
under `/api/rpc` in the Hono app and `serve.ts`; `apps/desktop` (Electron 45) runs `invoke` in the main process on the
Node driver and exposes it to the page over a sandboxed preload bridge (`window.track.invoke`, `onChange`), with an
IPC sender check and a smoke test (`TRACK_SMOKE`) that proves a row written by another process is read through the bridge.

Web (stage 1 of the server switch): `accountsRpc` also supplies the person's own `prefs` store, the organization zone as
`Ctx.reportZone` (reports and the CSV cut months in it) and `Ctx.account` (`session.get` returns it as `account`). The
SPA's HTTP transport reaches it at `/api/rpc`; `sync.*` stay device-only. See AGENTS.md ("Web app").

Team (stage 2): `members.*` and `account.*` are in the registry but only work on a server with accounts. They go through
`Ctx.team` and `Ctx.accountHost` (interfaces in `@track/api`, implemented in `packages/server`), so the desktop bundle
never imports Better Auth. The hosts return data; the SPA words it.
