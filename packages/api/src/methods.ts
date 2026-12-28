import { workdayHours } from "@track/core";
import { resolvePeriod } from "@track/shared/period";
import * as s from "@track/shared/schemas";
import { z } from "zod";
import * as account from "./commands/account";
import * as clients from "./commands/clients";
import * as device from "./commands/device";
import * as entries from "./commands/entries";
import * as preferences from "./commands/preferences";
import * as projects from "./commands/projects";
import * as team from "./commands/team";
import * as timer from "./commands/timer";
import type { Ctx } from "./context";
import { entriesCsv } from "./csv";
import * as q from "./queries";

/** One method of TrackApi: its input schema (the transport validates with it) and what it does. */
type Method<I extends z.ZodType = z.ZodType, O = unknown> = {
  input: I;
  run: (input: z.output<I>, ctx: Ctx) => O;
  /** Changes data: a transport that watches the database tells its own windows to refresh after it. */
  write?: boolean;
};
const method = <I extends z.ZodType, O>(input: I, run: (input: z.output<I>, ctx: Ctx) => O): Method<I, O> => ({
  input,
  run,
});

/** A method that changes data. */
const command = <I extends z.ZodType, O>(input: I, run: (input: z.output<I>, ctx: Ctx) => O): Method<I, O> => ({
  input,
  run,
  write: true,
});

const none = z.object({}).optional();
const range = z.enum(["week", "month"]);
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const iso = z.string().datetime({ offset: true });
const page = z.number().int().min(1).default(1);
const limit = z.number().int().min(1).max(100).optional();
const sort = z.object({ id: z.string(), dir: z.enum(["asc", "desc"]) }).optional();
const periodInput = z.object({ range, date: date.optional() });

const periodOf = (i: { range: "week" | "month"; date?: string }, c: Ctx) =>
  resolvePeriod(c.zone, i.range, i.date, c.now?.(), c.locale);

/**
 * Every personal method (what the desktop app has too; the team methods are HTTP-only and come later). Names are
 * "group.name". Queries first, then commands. Inputs are JSON; the person, their zone and language come from `ctx`.
 */
export const methods = {
  // --- queries ---
  "session.get": method(none, (_i, c) => ({
    userId: c.actor.userId,
    /** The signed-in account on a server; null on the desktop. */
    account: c.account ?? null,
    zone: c.zone,
    locale: c.locale || "en",
    /** Length of a working day, to turn planned days into hours. */
    hoursPerDay: workdayHours(),
  })),
  "capabilities.get": method(none, (_i, c) => q.getCapabilities(c.actor)),
  "timers.running": method(none, (_i, c) => q.getRunningTimers(c.actor)),
  "timers.usage": method(none, (_i, c) => q.getRunningUsage(c.actor, c.now?.())),
  "timers.last": method(none, (_i, c) => q.getLastTracked(c.actor, c.now?.())),
  "stats.period": method(periodInput, (i, c) => q.getPeriodStats(periodOf(i, c), c.actor, c.now?.())),
  "stats.daily": method(z.object({ weeks: z.number().int().min(1).max(260) }), (i, c) =>
    q.getDailyTotals(c.actor, c.zone, i.weeks, c.now?.()),
  ),
  "schedule.get": method(periodInput, (i, c) => q.getSchedule(periodOf(i, c), c.actor, c.now?.())),
  "entries.list": method(
    z.object({ from: iso.optional(), to: iso.optional(), mine: z.boolean().optional() }).optional(),
    (i, c) =>
      q.getEntries(
        c.actor,
        { from: i?.from ? new Date(i.from) : undefined, to: i?.to ? new Date(i.to) : undefined },
        c.now?.(),
        { mine: i?.mine },
      ),
  ),
  "entries.today": method(none, (_i, c) => q.getTodayEntries(c.actor, c.zone, c.now?.())),
  "entries.latest": method(z.object({ limit }).optional(), (i, c) => q.getLatestEntries(c.actor, i?.limit, c.now?.())),
  "entries.history": method(
    z.object({
      from: z.string().default(""),
      to: z.string().default(""),
      client: z.string().default(""),
      project: z.string().default(""),
      page,
    }),
    (i, c) => q.getHistory(c.actor, i, c.zone, c.now?.()),
  ),
  "filters.options": method(none, (_i, c) => q.getFilterOptions(c.actor)),
  "clients.tree": method(none, (_i, c) => q.getClientTree(c.actor, c.now?.())),
  "clients.detail": method(
    z.object({ slug: z.string(), range, date: date.optional(), page, sort }),
    (i, c) => q.getClientDetail(c.actor, i.slug, periodOf(i, c), i.page, c.now?.(), i.sort) ?? null,
  ),
  "clients.choices": method(none, (_i, c) => q.getClientChoices(c.actor)),
  "clients.palette": method(none, (_i, c) => q.getClientPalette(c.actor)),
  "projects.list": method(none, (_i, c) => q.getProjects(c.actor, c.now?.())),
  "projects.detail": method(
    z.object({ key: z.string(), range, date: date.optional(), page, sort }),
    (i, c) => q.getProjectDetail(c.actor, i.key, periodOf(i, c), i.page, c.now?.(), i.sort) ?? null,
  ),
  "projects.trackable": method(none, (_i, c) => q.getTrackableProjects(c.actor)),
  "projects.recent": method(z.object({ limit }).optional(), (i, c) =>
    q.getRecentProjects(c.actor, i?.limit, c.now?.()),
  ),
  "projects.pinned": method(z.object({ ids: z.array(z.string()).max(50) }), (i, c) =>
    q.getPinnedProjects(c.actor, i.ids),
  ),
  "projects.mergeTargets": method(none, (_i, c) => q.getMergeTargets(c.actor)),
  "projects.budgets": method(z.object({ limit }).optional(), (i, c) =>
    q.getBudgetProjects(c.actor, i?.limit, c.now?.()),
  ),
  "report.get": method(
    z.object({ client: z.string(), month: z.string().regex(/^\d{4}-\d{2}$/) }),
    (i, c) => q.getReport(c.actor, i, c.reportZone ?? c.zone, c.now?.()) ?? null,
  ),
  "report.csv": method(z.object({ client: z.string(), month: z.string().regex(/^\d{4}-\d{2}$/) }), (i, c) => {
    const zone = c.reportZone ?? c.zone;
    const report = q.getReport(c.actor, i, zone, c.now?.());
    if (!report) return null;
    const who = (report.client?.slug ?? "all").replace(/[^\w-]/g, "_");
    return { filename: `track-${who}-${report.month}.csv`, csv: entriesCsv(report.entries, zone) };
  }),
  "preferences.get": method(none, (_i, c) => preferences.getPreferences(c)),
  // --- the team (a server with accounts; the context's `team`) ---
  "members.list": method(none, team.membersView),
  "members.access": method(s.memberIdInput, team.memberAccess),
  "members.projectTeam": method(z.object({ projectId: z.string().min(1) }), team.projectTeam),
  "members.clientTeam": method(z.object({ clientId: z.string().min(1) }), team.clientTeam),
  "account.get": method(none, account.accountView),
  "account.devices": method(none, account.devices),
  "account.orgZone": method(none, account.orgZone),
  "search.index": method(none, (_i, c) => q.getSearchIndex(c.actor)),

  // --- commands ---
  "timer.start": command(s.startTimerInput, timer.startTimer),
  "timer.stop": command(s.stopTimerInput, timer.stopTimer),
  "timer.switch": command(s.switchTimerInput, timer.switchTimer),
  "timer.describe": command(s.timerDescriptionInput, timer.setTimerDescription),
  "timer.shiftStart": command(s.timerStartInput, timer.shiftTimerStart),
  "timer.resume": command(s.resumeTimerInput, timer.resumeLastTimer),
  "entries.add": command(s.addEntryInput, entries.addEntry),
  "entries.edit": command(s.editEntryInput, entries.editEntry),
  "entries.delete": command(s.entryIdInput, entries.deleteEntry),
  "entries.restore": command(s.entryIdInput, entries.restoreEntry),
  "preferences.setZone": command(s.zoneInput, preferences.setZone),
  "preferences.setTheme": command(s.themeInput, preferences.setTheme),
  "preferences.setLocale": command(s.localeInput, preferences.setLocale),
  "dashboard.save": command(s.dashboardLayoutInput, preferences.saveDashboard),
  "dashboard.reset": command(none, (_i, c) => preferences.resetDashboard(c)),
  // --- this computer's own sync (the context must carry a `device`; a server's never does) ---
  "sync.status": method(none, device.syncStatus),
  "sync.loginStart": command(z.object({ url: z.string().min(1) }), device.loginStart),
  "sync.loginFinish": command(z.object({ uploadExisting: z.boolean().optional() }), device.loginFinish),
  "sync.loginToken": command(
    z.object({ url: z.string().min(1), token: z.string().min(1), uploadExisting: z.boolean().optional() }),
    device.loginToken,
  ),
  "sync.run": command(none, device.syncRun),
  "sync.logout": command(z.object({ reset: z.boolean().optional() }), device.logout),
  "members.invite": command(s.inviteForm, team.invite),
  "members.resend": command(s.invitationIdInput, team.resendInvitation),
  "members.cancel": command(s.invitationIdInput, team.cancelInvitation),
  "members.changeRole": command(s.changeRoleInput, team.changeRole),
  "members.remove": command(s.memberIdInput, team.removeMember),
  "members.assignProject": command(s.assignInput, team.assignProject),
  "members.unassignProject": command(s.unassignInput, team.unassignProject),
  "members.assignClient": command(s.assignClientInput, team.assignClient),
  "members.unassignClient": command(s.unassignClientInput, team.unassignClient),
  "members.setAssignments": command(s.assignmentsInput, team.setAssignments),
  "account.setOrgZone": command(s.zoneInput, account.setOrgZone),
  "account.revokeDevice": command(s.revokeDeviceInput, account.revokeDevice),
  "account.revokeOthers": command(none, account.revokeOthers),
  "account.emailPasswordLink": command(none, account.emailPasswordLink),
  "pins.toggle": command(s.togglePinInput, preferences.toggleProjectPin),
  "clients.create": command(s.clientForm, clients.createClient),
  "clients.update": command(s.updateClientInput, clients.updateClient),
  "clients.delete": command(s.idInput, clients.deleteClient),
  "projects.create": command(s.projectForm, projects.createProject),
  "projects.update": command(s.updateProjectInput, projects.updateProject),
  "projects.archive": command(s.archiveProjectInput, projects.archiveProject),
  "projects.delete": command(s.deleteProjectInput, projects.deleteProject),
} satisfies Record<string, Method>;

export type Methods = typeof methods;
export type MethodName = keyof Methods;

type Fn<M extends Method> = (
  ...args: undefined extends z.input<M["input"]> ? [input?: z.input<M["input"]>] : [input: z.input<M["input"]>]
) => Promise<Awaited<ReturnType<M["run"]>>>;
type GroupOf<K> = K extends `${infer G}.${string}` ? G : never;

/**
 * The API as the UI sees it: `api.entries.add(input)`, every call async, a failure rejects with `ApiError`. The same
 * type for the in-process and the HTTP transport.
 */
export type TrackApi = {
  [G in GroupOf<MethodName>]: {
    [K in MethodName as K extends `${G}.${infer N}` ? N : never]: Fn<Methods[K]>;
  };
};
