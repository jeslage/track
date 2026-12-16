import { afterAll, expect, mock, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.TRACK_DB = join(mkdtempSync(join(tmpdir(), "track-")), "t.db");
process.env.TRACK_MIN_SECONDS = "0"; // keep even instant timers, so stop and switch report "Stopped"

// Server actions run for real (schemas, core, a temp database); only the two Next-only imports are replaced.
const revalidated: unknown[][] = [];
mock.module("server-only", () => ({}));
mock.module("next/cache", () => ({ revalidatePath: (...args: unknown[]) => revalidated.push(args) }));

const core = await import("@track/core");

// The dashboard with accounts runs in strict mode: a core mutation without an explicit actor throws instead of acting as
// the local user. Running every action test that way proves each action, and every core call nested inside one,
// passes the actor on.
core.requireExplicitActors();
// Strict mode is process-wide and bun runs every test file in one process, so give it back for the files after this one.
afterAll(() => core.requireExplicitActors(false));

// Who is signed in is decided by lib/session.ts (cookies, the auth database); here a test says who it is. It starts as
// the local user, which is what a dashboard without accounts always is.
type TestSession = {
  actor: import("@track/core").Actor;
  email: string | null;
  zone: string;
  reportZone: string;
  token: string | null;
} | null;
const ZONE = "Europe/Berlin";
const localSession = { actor: core.LOCAL_ACTOR, email: null, zone: ZONE, reportZone: ZONE, token: null };
const signedIn: { session: TestSession } = { session: localSession };
mock.module("@/lib/session", () => ({
  currentSession: async () => signedIn.session,
  requireSession: async () => signedIn.session,
}));
const { toZonedInput, zonedInstant } = await import("@track/core/pure");
const timer = await import("@/lib/actions/timer");
const entriesActions = await import("@/lib/actions/entries");
const clientsActions = await import("@/lib/actions/clients");
const projectsActions = await import("@/lib/actions/projects");
type ActionResult<T> = import("@/lib/action-result").ActionResult<T>;

/** The data of a successful result; a failure fails the test with the action's message. */
function ok<T>(result: ActionResult<T>): T {
  if (!result.ok) throw new Error(`action failed: ${result.error}`);
  return result.data;
}
function failed<T>(result: ActionResult<T>) {
  if (result.ok) throw new Error("action should have failed");
  return result;
}

const makeClient = async (name: string, code: string) => {
  ok(
    await clientsActions.createClientAction({
      name,
      code,
      color: "",
      notes: "",
      currency: "",
      rate: "",
      properties: [],
    }),
  );
  const client = core.findClient(name);
  if (!client) throw new Error("client missing");
  return client;
};
const makeProject = async (name: string, client = "", planned = "") => {
  const { key } = ok(
    await projectsActions.createProjectAction({
      name,
      client,
      planned,
      rate: "",
      properties: [],
      notes: "",
      billable: true,
    }),
  );
  const project = core.findProjectByName(key);
  if (!project) throw new Error("project missing");
  return { project, key };
};

test("invalid input gives field errors, a broken rule gives its message, and neither refreshes the pages", async () => {
  revalidated.length = 0;
  const invalid = failed(
    await clientsActions.createClientAction({
      name: "",
      code: "",
      color: "",
      notes: "",
      currency: "",
      rate: "",
      properties: [],
    }),
  );
  expect(invalid.fieldErrors?.name).toBe("Enter a name");

  const rule = failed(await timer.startTimer({ project: "No such project", description: "" }));
  expect(rule.error).toBe("No project 'No such project'.");
  expect(revalidated).toEqual([]);
});

test("a successful action refreshes the whole layout", async () => {
  revalidated.length = 0;
  await makeClient("Refresh client", "RF");
  expect(revalidated).toEqual([["/", "layout"]]);
});

test("clients: create, reject a duplicate, change the code (the page slug follows), delete keeps projects", async () => {
  const created = ok(
    await clientsActions.createClientAction({
      name: "Acme Co",
      code: "ac",
      color: "",
      notes: "",
      currency: "",
      rate: "",
      properties: [],
    }),
  );
  expect(created.message).toBe("Added Acme Co");
  expect(created.slug).toBe("AC");

  expect(
    failed(
      await clientsActions.createClientAction({
        name: "acme co",
        code: "",
        color: "",
        notes: "",
        currency: "",
        rate: "",
        properties: [],
      }),
    ).error,
  ).toContain("already exists");

  const client = core.findClient("Acme Co");
  if (!client) throw new Error("client missing");
  const updated = ok(
    await clientsActions.updateClientAction({
      id: client.id,
      name: "Acme Co",
      code: "ACM",
      color: "",
      notes: "vip",
      currency: "",
      rate: "",
      properties: [],
    }),
  );
  expect(updated.slug).toBe("ACM");
  expect(core.findClient("Acme Co")?.notes).toBe("vip");

  const { key } = await makeProject("Acme site", client.id);
  expect(key).toBe("ACM-1");
  expect(ok(await clientsActions.deleteClientAction({ id: client.id })).message).toBe(
    "Removed client, 1 project now without client",
  );
  expect(core.findProjectByName("Acme site")?.clientId).toBeNull();
});

test("projects: planned days, moving to a client changes the key, archive and restore", async () => {
  const client = await makeClient("Planned client", "PL");
  const { project, key } = await makeProject("Budgeted", "", "5d");
  expect(key).toMatch(/^INT-\d+$/);
  expect(core.getProject(project.id)?.plannedMinutes).toBe(5 * 8 * 60);

  const moved = ok(
    await projectsActions.updateProjectAction({
      id: project.id,
      name: "Budgeted",
      client: client.id,
      planned: "7:30",
      rate: "",
      properties: [],
      notes: "",
      billable: true,
    }),
  );
  expect(moved.key).toBe("PL-1");
  expect(core.getProject(project.id)?.plannedMinutes).toBe(450);

  expect(ok(await projectsActions.archiveProjectAction({ id: project.id, archived: true })).message).toBe(
    "Archived Budgeted",
  );
  expect(core.getProject(project.id)?.archived).not.toBeNull();
  ok(await projectsActions.archiveProjectAction({ id: project.id, archived: false }));
  expect(core.getProject(project.id)?.archived).toBeNull();

  expect(
    failed(
      await projectsActions.createProjectAction({
        name: "Bad",
        client: "",
        planned: "soon",
        rate: "",
        properties: [],
        notes: "",
        billable: true,
      }),
    ).fieldErrors?.planned,
  ).toBeTruthy();
});

test("timer: start, refuse a second start, stale stop, switch, stop", async () => {
  const a = await makeProject("Timer A");
  const b = await makeProject("Timer B");
  const leftover = core.runningEntry();
  if (leftover) core.finishEntry(leftover.id, new Date(), core.LOCAL_ACTOR);

  expect(ok(await timer.startTimer({ project: a.key, description: "first" })).message).toContain(a.key);
  const running = core.runningEntry();
  expect(running?.description).toBe("first");
  expect(failed(await timer.startTimer({ project: b.key, description: "" })).error).toContain("Already tracking");

  expect(failed(await timer.stopTimer({ id: "stale-id", at: "" })).error).toBe("That timer is no longer running.");

  const switched = ok(await timer.switchTimer({ project: b.key, description: "", at: "" }));
  expect(switched.message).toContain(`Stopped ${a.key}`);
  expect(switched.message).toContain(`Tracking ${b.key}`);
  expect(core.runningEntry()?.projectId).toBe(b.project.id);

  const now = core.runningEntry();
  if (!now) throw new Error("nothing running");
  expect(ok(await timer.stopTimer({ id: now.id, at: "" })).message).toContain(`Stopped ${b.key}`);
  expect(core.runningEntry()).toBeUndefined();
});

test("timer card: edit the note, resume the last entry, move the start (never into the future)", async () => {
  const a = await makeProject("Card A");
  const leftover = core.runningEntry();
  if (leftover) core.finishEntry(leftover.id, new Date(), core.LOCAL_ACTOR);

  ok(await timer.startTimer({ project: a.key, description: "first" }));
  const running = core.runningEntry();
  if (!running) throw new Error("nothing running");

  // The note: a stale id is refused, the same text changes nothing, a new one is saved (empty clears it).
  expect(failed(await timer.setTimerDescription({ id: "stale", description: "x" })).error).toBe(
    "That timer is no longer running.",
  );
  expect(ok(await timer.setTimerDescription({ id: running.id, description: "first" })).message).toBe(
    "Nothing to change.",
  );
  ok(await timer.setTimerDescription({ id: running.id, description: "  second  " }));
  expect(core.runningEntry()?.description).toBe("second");

  // Resume: refused while a timer runs, then starts again on the last entry's project and note.
  expect(failed(await timer.resumeLastTimer({})).error).toContain("Already tracking");
  ok(await timer.stopTimer({ id: running.id, at: "" }));
  ok(await timer.resumeLastTimer({}));
  const resumed = core.runningEntry();
  if (!resumed) throw new Error("nothing resumed");
  expect(resumed.projectId).toBe(a.project.id);
  expect(resumed.description).toBe("second");
  ok(await timer.setTimerDescription({ id: resumed.id, description: "" }));
  expect(core.runningEntry()?.description).toBeNull();

  // The start is typed on the person's clock (Berlin here) and may not be in the future.
  const earlier = toZonedInput(ZONE, new Date(Date.now() - 30 * 60_000));
  ok(await timer.shiftTimerStart({ id: resumed.id, start: earlier }));
  const moved = core.runningEntry();
  expect(toZonedInput(ZONE, moved?.startedAt ?? "")).toBe(earlier);
  const later = toZonedInput(ZONE, new Date(Date.now() + 2 * 3_600_000));
  expect(failed(await timer.shiftTimerStart({ id: resumed.id, start: later })).error).toBe(
    "The start time is in the future.",
  );
  expect(core.runningEntry()?.startedAt).toBe(moved?.startedAt);
  core.finishEntry(resumed.id, new Date(), core.LOCAL_ACTOR);
});

test("entries: add, an untouched edit keeps its seconds, edit, delete and undo", async () => {
  const { project, key } = await makeProject("Entry project");
  const added = ok(
    await entriesActions.addEntryAction({
      project: key,
      description: "wrote",
      start: "2026-01-05T09:00",
      end: "2026-01-05T10:30",
    }),
  );
  expect(added.message).toBe(`Added 1h 30m to ${key} Entry project`);

  // An entry with seconds: opening the form and saving without changes must not move it.
  const withSeconds = core.addEntry(
    {
      projectId: project.id,
      description: "",
      startedAt: zonedInstant(ZONE, 2026, 1, 6, 9, 0, 37),
      endedAt: zonedInstant(ZONE, 2026, 1, 6, 10, 0, 12),
    },
    core.LOCAL_ACTOR,
  );
  const form = {
    id: withSeconds.id,
    project: key,
    description: "",
    start: toZonedInput(ZONE, withSeconds.startedAt),
    end: toZonedInput(ZONE, withSeconds.endedAt as string),
  };
  expect(ok(await entriesActions.editEntryAction(form)).message).toBe("Nothing changed");
  expect(core.getEntry(withSeconds.id)?.startedAt).toBe(withSeconds.startedAt);

  expect(ok(await entriesActions.editEntryAction({ ...form, description: "now described" })).message).toBe(
    `Updated ${key} Entry project`,
  );
  const edited = core.getEntry(withSeconds.id);
  expect(edited?.description).toBe("now described");
  expect(edited?.startedAt).toBe(withSeconds.startedAt);

  expect(failed(await entriesActions.editEntryAction({ ...form, end: "" })).error).toBeTruthy(); // finished entries need an end

  expect(ok(await entriesActions.deleteEntryAction({ id: withSeconds.id })).message).toContain("Deleted");
  expect(core.getEntry(withSeconds.id)).toBeUndefined();
  expect(ok(await entriesActions.restoreEntryAction({ id: withSeconds.id })).message).toBe("Restored 59m");
  expect(core.getEntry(withSeconds.id)).toBeDefined();
  expect(failed(await entriesActions.restoreEntryAction({ id: "missing" })).error).toBe("That entry doesn't exist.");
});

test("deleting a project: entries need the typed phrase, a merge target needs nothing", async () => {
  const doomed = await makeProject("Doomed project");
  const keeper = await makeProject("Keeper project");
  const entry = core.addEntry(
    {
      projectId: doomed.project.id,
      startedAt: zonedInstant(ZONE, 2026, 1, 7, 9, 0),
      endedAt: zonedInstant(ZONE, 2026, 1, 7, 10, 0),
    },
    core.LOCAL_ACTOR,
  );

  const noPhrase = failed(
    await projectsActions.deleteProjectAction({ id: doomed.project.id, mergeInto: "", confirm: "yes please" }),
  );
  expect(noPhrase.error).toBe('Type "delete project" to confirm.');
  expect(core.getProject(doomed.project.id)?.deletedAt).toBeNull();

  const merged = ok(
    await projectsActions.deleteProjectAction({ id: doomed.project.id, mergeInto: keeper.project.id, confirm: "" }),
  );
  expect(merged.mergedInto).toBe(keeper.key);
  expect(core.getEntry(entry.id)?.projectId).toBe(keeper.project.id);
  expect(core.findProjectByName("Doomed project")).toBeUndefined();

  const withEntries = await makeProject("Deleted with entries");
  core.addEntry(
    {
      projectId: withEntries.project.id,
      startedAt: zonedInstant(ZONE, 2026, 1, 8, 9, 0),
      endedAt: zonedInstant(ZONE, 2026, 1, 8, 10, 0),
    },
    core.LOCAL_ACTOR,
  );
  const gone = ok(
    await projectsActions.deleteProjectAction({
      id: withEntries.project.id,
      mergeInto: "",
      confirm: "  Delete Project ",
    }),
  );
  expect(gone.message).toBe("Deleted Deleted with entries and its 1 entry");

  const empty = await makeProject("Empty project");
  expect(
    ok(await projectsActions.deleteProjectAction({ id: empty.project.id, mergeInto: "", confirm: "" })).message,
  ).toBe("Removed Empty project");
});

test("without a session no action runs, nothing is written and nothing is refreshed", async () => {
  const before = core.listClients().length;
  revalidated.length = 0;
  signedIn.session = null;
  try {
    const results = [
      await clientsActions.createClientAction({
        name: "Nobody",
        code: "",
        color: "",
        notes: "",
        currency: "",
        rate: "",
        properties: [],
      }),
      await timer.startTimer({ project: "Whatever", description: "" }),
      await entriesActions.deleteEntryAction({ id: "x" }),
      await projectsActions.createProjectAction({
        name: "Nobody",
        client: "",
        planned: "",
        rate: "",
        properties: [],
        notes: "",
        billable: true,
      }),
    ];
    for (const r of results) expect(failed(r).error).toBe("Please sign in.");
    expect(core.listClients()).toHaveLength(before);
    expect(revalidated).toEqual([]);
  } finally {
    signedIn.session = localSession;
  }
});

test("the signed-in actor is the one core checks, so a missing permission is refused with a message", async () => {
  const { project } = await makeProject("Permission project");
  const tracker = {
    userId: "u1",
    orgId: null,
    permissions: new Set<import("@track/core").Permission>(["entry:track"]),
    assigned: "all" as const,
    led: new Set<string>(),
    assignedClients: new Set<string>(),
    ledClients: new Set<string>(),
  };
  signedIn.session = { actor: tracker, email: "u1@example.com", zone: ZONE, reportZone: ZONE, token: "t" };
  try {
    const leftover = core.runningEntry();
    if (leftover) core.finishEntry(leftover.id, new Date(), core.LOCAL_ACTOR);
    expect(ok(await timer.startTimer({ project: project.name, description: "allowed" })).message).toContain("Tracking"); // entry:track
    expect(
      failed(
        await clientsActions.createClientAction({
          name: "Refused",
          code: "",
          color: "",
          notes: "",
          currency: "",
          rate: "",
          properties: [],
        }),
      ).error,
    ).toContain("permission");
    expect(
      failed(
        await projectsActions.createProjectAction({
          name: "Refused",
          client: "",
          planned: "",
          rate: "",
          properties: [],
          notes: "",
          billable: true,
        }),
      ).error,
    ).toContain("create projects");
    expect(core.findClient("Refused")).toBeUndefined();
  } finally {
    signedIn.session = localSession;
    const running = core.runningEntry();
    if (running) core.finishEntry(running.id, new Date(), core.LOCAL_ACTOR);
  }
});

test("a time typed in the form is read on the signed-in person's clock, whatever the server's zone is", async () => {
  const { key } = await makeProject("Zone project");
  const startedAts: Record<string, string> = {};
  for (const zone of ["Asia/Tokyo", "America/New_York", "Europe/Berlin"]) {
    signedIn.session = { ...localSession, zone, reportZone: zone };
    ok(
      await entriesActions.addEntryAction({
        project: key,
        description: zone,
        start: "2026-07-01T09:00",
        end: "2026-07-01T10:00",
      }),
    );
    startedAts[zone] = core.entriesBetween(new Date(0), new Date("2027-01-01")).find((e) => e.description === zone)
      ?.startedAt as string;
  }
  signedIn.session = localSession;
  // 09:00 in Tokyo (+9), New York (-4, summer) and Berlin (+2)
  expect(startedAts["Asia/Tokyo"]).toBe("2026-07-01T00:00:00.000Z");
  expect(startedAts["America/New_York"]).toBe("2026-07-01T13:00:00.000Z");
  expect(startedAts["Europe/Berlin"]).toBe("2026-07-01T07:00:00.000Z");
});

test("preferences: a machine without accounts keeps its zone in meta, and a bad zone is refused", async () => {
  const preferences = await import("@/lib/actions/preferences");
  const saved = process.env.TRACK_TZ;
  process.env.TRACK_TZ = "";
  try {
    expect(ok(await preferences.setDisplayZoneAction({ zone: "Asia/Tokyo" })).message).toContain("Asia/Tokyo");
    expect(core.localZone()).toBe("Asia/Tokyo"); // the CLI reads the same setting
    expect(failed(await preferences.setDisplayZoneAction({ zone: "Mars/Olympus" })).error).toBeTruthy();
    expect(core.localZone()).toBe("Asia/Tokyo");
    ok(await preferences.setDisplayZoneAction({ zone: "" }));
    expect(core.localZone()).toBe(core.systemZone());
    // Reports follow your own zone without accounts, so there is nothing to set.
    expect(failed(await preferences.setOrganizationZoneAction({ zone: "Europe/Berlin" })).error).toMatch(/no accounts/);
  } finally {
    process.env.TRACK_TZ = saved ?? "";
    core.deleteMeta(core.ZONE_META_KEY);
  }
});

test("dashboard layout: saved in meta without accounts, repeats kept, refused when malformed, reset to the default", async () => {
  const preferences = await import("@/lib/actions/preferences");
  const { defaultLayout, parseLayout, DASHBOARD_META_KEY } = await import("@/lib/dashboard-layout");
  try {
    const layout = { v: 1 as const, rows: [{ id: "a", kind: "two" as const, slots: ["byClient" as const, null] }] };
    expect(ok(await preferences.saveDashboardAction(layout)).message).toBeTruthy();
    expect(parseLayout(core.getMeta(DASHBOARD_META_KEY))).toEqual(layout);
    // A widget may be placed several times.
    const twice = {
      v: 1 as const,
      rows: [
        { id: "b", kind: "two" as const, slots: ["perDay" as const, "perDay" as const] },
        { id: "b2", kind: "full" as const, slots: ["perDay" as const] },
      ],
    };
    ok(await preferences.saveDashboardAction(twice));
    const stored = parseLayout(core.getMeta(DASHBOARD_META_KEY));
    expect(stored.rows.flatMap((r) => r.slots).filter((w) => w === "perDay")).toHaveLength(3);
    // Malformed input changes nothing.
    const bad = { v: 1, rows: [{ id: "c", kind: "four", slots: [null] }] };
    failed(await preferences.saveDashboardAction(bad as never));
    expect(parseLayout(core.getMeta(DASHBOARD_META_KEY))).toEqual(stored);
    ok(await preferences.resetDashboardAction());
    expect(core.getMeta(DASHBOARD_META_KEY)).toBeUndefined();
    expect(parseLayout(core.getMeta(DASHBOARD_META_KEY))).toEqual(defaultLayout());
  } finally {
    core.deleteMeta(DASHBOARD_META_KEY);
  }
});

test("pinned projects: toggled in meta without accounts, refused for a missing project, capped, unpin always works", async () => {
  const pinnedActions = await import("@/lib/actions/pinned");
  const { PINNED_META_KEY, MAX_PINNED, parsePinned } = await import("@/lib/pinned");
  const stored = () => parsePinned(core.getMeta(PINNED_META_KEY));
  try {
    const { project } = await makeProject("Pin me");
    const pinned = ok(await pinnedActions.togglePinAction({ projectId: project.id }));
    expect(pinned.pinned).toBe(true);
    expect(stored()).toEqual([project.id]);
    // A project that doesn't exist can't be pinned.
    failed(await pinnedActions.togglePinAction({ projectId: "nope" }));
    expect(stored()).toEqual([project.id]);
    // Unpinning works, and also for an id that no longer resolves.
    core.setMeta(PINNED_META_KEY, JSON.stringify([project.id, "gone"]));
    expect(ok(await pinnedActions.togglePinAction({ projectId: "gone" })).pinned).toBe(false);
    expect(stored()).toEqual([project.id]);
    // The limit.
    const ids = [project.id];
    for (let i = 1; i < MAX_PINNED; i++) ids.push((await makeProject(`Pin ${i}`)).project.id);
    core.setMeta(PINNED_META_KEY, JSON.stringify(ids));
    const extra = (await makeProject("One too many")).project;
    failed(await pinnedActions.togglePinAction({ projectId: extra.id }));
    expect(stored()).toHaveLength(MAX_PINNED);
    expect(ok(await pinnedActions.togglePinAction({ projectId: project.id })).pinned).toBe(false);
  } finally {
    core.deleteMeta(PINNED_META_KEY);
  }
});

test("project notes are saved as Markdown, cleared with an empty value, and capped", async () => {
  const { project } = await makeProject("Notes project");
  const form = (notes: string) => ({
    id: project.id,
    name: "Notes project",
    client: "",
    planned: "",
    rate: "",
    properties: [],
    notes,
    billable: true,
  });
  ok(await projectsActions.updateProjectAction(form("**Call** first\n\n- one\n- two")));
  expect(core.getProject(project.id)?.notes).toBe("**Call** first\n\n- one\n- two");
  ok(await projectsActions.updateProjectAction(form("")));
  expect(core.getProject(project.id)?.notes).toBeNull();
  const tooLong = failed(await projectsActions.updateProjectAction(form("a".repeat(10_001))));
  expect(tooLong.fieldErrors?.notes).toContain("10,000");
});

test("messages and errors come back in the person's language", async () => {
  const before = signedIn.session;
  signedIn.session = { ...localSession, locale: "de" } as never;
  try {
    const refused = failed(await timer.startTimer({ project: "Nope", description: "" }));
    expect(refused.error).toBe("Kein Projekt „Nope“.");
    const invalid = failed(await clientsActions.createClientAction({ name: "", code: "" } as never));
    expect(invalid.fieldErrors?.name).toBe("Gib einen Namen ein");
  } finally {
    signedIn.session = before;
  }
});

test("a broken core rule comes back in the person's language, English without a session language", async () => {
  await makeClient("Rule Client", "RL");
  const before = signedIn.session;
  try {
    ok(
      await projectsActions.createProjectAction({
        name: "Rule Site",
        client: "",
        planned: "",
        rate: "",
        billable: true,
        properties: [],
        notes: "",
      } as never),
    );
    signedIn.session = { ...localSession, locale: "de" } as never;
    const clash = failed(
      await projectsActions.createProjectAction({
        name: "Rule Site",
        client: "",
        planned: "",
        rate: "",
        billable: true,
        properties: [],
        notes: "",
      } as never),
    );
    expect(clash.error).toBe("Ein Projekt mit dem Namen „Rule Site“ gibt es schon.");
    signedIn.session = localSession as never;
    const again = failed(
      await projectsActions.createProjectAction({
        name: "Rule Site",
        client: "",
        planned: "",
        rate: "",
        billable: true,
        properties: [],
        notes: "",
      } as never),
    );
    expect(again.error).toBe("A project called 'Rule Site' already exists.");
  } finally {
    signedIn.session = before;
  }
});
