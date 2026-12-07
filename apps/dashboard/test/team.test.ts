import { afterAll, expect, mock, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.TRACK_DB = join(mkdtempSync(join(tmpdir(), "track-")), "team.db");

mock.module("server-only", () => ({}));
mock.module("next/cache", () => ({ revalidatePath: () => undefined }));
mock.module("@/lib/auth-mode", () => ({ accountsEnabled: () => true }));

const core = await import("@track/core");
core.requireExplicitActors();
// Strict mode is process-wide and bun runs every test file in one process, so give it back for the files after this one.
afterAll(() => core.requireExplicitActors(false));
type Actor = import("@track/core").Actor;
const signedIn: { session: { actor: Actor; email: string | null; token: string | null } | null } = { session: null };
mock.module("@/lib/session", () => ({
  currentSession: async () => signedIn.session,
  requireSession: async () => signedIn.session,
}));

const { getDb, user } = await import("@track/db");
const auth = await import("@track/auth");
const data = await import("@/lib/data");
const membersView = await import("@/lib/members");
const members = await import("@/lib/actions/members");
const entriesActions = await import("@/lib/actions/entries");
const projectsActions = await import("@/lib/actions/projects");
const timer = await import("@/lib/actions/timer");
type ActionResult<T> = import("@/lib/action-result").ActionResult<T>;

getDb(); // the driver is registered by the lib/db that data.ts imports

const ok = <T>(r: ActionResult<T>): T => {
  if (!r.ok) throw new Error(`action failed: ${r.error}`);
  return r.data;
};
const failed = <T>(r: ActionResult<T>) => {
  if (r.ok) throw new Error("action should have failed");
  return r.error;
};

// An organization with an owner and, joined by invitation, an admin, a project owner and two members.
const addUser = (id: string) =>
  getDb()
    .insert(user)
    .values({ id, name: id, email: `${id}@x.io`, createdAt: new Date(), updatedAt: new Date() })
    .run();
addUser("owner");
auth.ensureOrganization("owner");
const asOwner = auth.actorFor("owner") as Actor;
for (const [id, role] of [
  ["adam", "admin"],
  ["pat", "member"],
  ["ann", "member"],
  ["bob", "member"],
] as const) {
  const invitation = auth.createInvitation({ email: `${id}@x.io`, role }, asOwner);
  addUser(id);
  auth.acceptInvitation(invitation.id, id);
}
const as = (id: string) => {
  signedIn.session = { actor: auth.actorFor(id) as Actor, email: `${id}@x.io`, token: id };
  return signedIn.session.actor;
};

as("owner");
const site = core.createProject({ name: "Site" }, asOwner);
const app = core.createProject({ name: "App" }, asOwner);
core.assignProject(site.id, "ann", "member", asOwner);
core.assignProject(site.id, "bob", "member", asOwner);
core.assignProject(app.id, "bob", "member", asOwner);
core.assignProject(site.id, "pat", "lead", asOwner);
// pat leads this client (so may create projects under it); the other client has a project pat is only a member of
const patCo = core.createClient({ name: "Pat Co", code: "PC" }, asOwner);
core.assignClient(patCo.id, "pat", "lead", asOwner);
const other = core.createClient({ name: "Other Co", code: "OC" }, asOwner);
const otherProject = core.createProject({ name: "Other one", clientId: other.id }, asOwner);
core.assignProject(otherProject.id, "pat", "member", asOwner);

const hourAgo = () => new Date(Date.now() - 3_600_000);
const ann = as("ann");
const annsEntry = core.addEntry(
  { projectId: site.id, startedAt: hourAgo(), endedAt: new Date(Date.now() - 1000) },
  ann,
);
const bobsEntry = core.addEntry(
  { projectId: app.id, startedAt: hourAgo(), endedAt: new Date(Date.now() - 1000) },
  as("bob"),
);

test("pickers and reads list only what the person is assigned to and has tracked", () => {
  expect(data.getTrackableProjects(as("ann")).map((p) => p.name)).toEqual(["Site"]);
  expect(data.getTrackableProjects(as("bob")).map((p) => p.name)).toEqual(["App", "Site"]);
  expect(data.getTrackableProjects(as("owner")).map((p) => p.name)).toEqual(["App", "Other one", "Site"]);
  expect(data.getRecentProjects(as("ann")).map((p) => p.name)).toEqual(["Site"]);
  expect(data.getEntries(as("ann")).map((e) => e.id)).toEqual([annsEntry.id]);
  expect(data.getMergeTargets(as("ann")).map((t) => t.name)).toEqual(["Site"]);
});

test("a member can't edit, delete or restore somebody else's entry through the actions", async () => {
  as("bob");
  const edit = {
    id: annsEntry.id,
    project: "Site",
    description: "mine",
    start: "2026-01-01T09:00",
    end: "2026-01-01T10:00",
  };
  expect(failed(await entriesActions.editEntryAction(edit))).toMatch(/doesn't exist/);
  expect(failed(await entriesActions.deleteEntryAction({ id: annsEntry.id }))).toMatch(/doesn't exist/);
  expect(failed(await entriesActions.restoreEntryAction({ id: annsEntry.id }))).toMatch(/doesn't exist/);
  expect(core.getEntry(annsEntry.id, asOwner)?.deletedAt).toBeNull();
});

test("a member can't start a timer on a project they aren't on", async () => {
  as("ann");
  expect(failed(await timer.startTimer({ project: "App", description: "" }))).toBe("No project 'App'.");
  expect(ok(await timer.startTimer({ project: "Site", description: "" })).message).toContain("Tracking");
  // bob's timer is his own: he can start one too, and ann's stays running
  as("bob");
  ok(await timer.startTimer({ project: "App", description: "" }));
  expect(data.getRunningTimers(as("ann")).map((t) => t.project)).toEqual(["Site"]);
  expect(data.getRunningTimers(as("bob")).map((t) => t.project)).toEqual(["App"]);
  for (const id of ["ann", "bob"])
    core.finishEntry(core.runningEntry(as(id))?.id as string, new Date(), auth.actorFor(id));
});

test("a project owner sees the team on projects they lead, with names, and can't edit their entries", () => {
  const pat = as("pat");
  const entries = data.getEntries(pat);
  expect(entries.map((e) => e.id)).toContain(annsEntry.id);
  expect(entries.find((e) => e.id === annsEntry.id)).toMatchObject({ own: false, person: "ann" });
  expect(entries.map((e) => e.id)).not.toContain(bobsEntry.id); // on a project they don't lead
  expect(data.getEntries(pat, {}, new Date(), { mine: true })).toEqual([]);
});

test("budgets are shown only to those who may read everyone's time on the project", () => {
  as("owner");
  core.updateProject(site.id, { plannedMinutes: 600 }, asOwner);
  const budget = (id: string) => data.getProjects(as(id)).find((p) => p.name === "Site")?.plannedMinutes ?? null;
  expect([budget("owner"), budget("pat"), budget("ann")]).toEqual([600, 600, null]);
});

test("capabilities and the per-project flags follow the role", () => {
  expect(data.getCapabilities(as("owner"))).toMatchObject({ canInvite: true, canManageMembers: true, seesTeam: true });
  expect(data.getCapabilities(as("adam"))).toMatchObject({ canInvite: true, canManageMembers: false, seesTeam: true });
  expect(data.getCapabilities(as("pat"))).toMatchObject({
    canCreateProject: false, // not organization-wide: only under clients they lead
    createInClients: [patCo.id],
    canManageClients: false,
    seesTeam: true,
  });
  expect(data.getCapabilities(as("ann"))).toMatchObject({ canInvite: false, canCreateProject: false, seesTeam: false });
  const flags = (id: string) => {
    const p = data.getProjects(as(id)).find((p) => p.name === "Site");
    return [p?.canEdit, p?.canDelete, p?.canAssign];
  };
  expect([flags("owner"), flags("pat"), flags("ann")]).toEqual([
    [true, true, true],
    [true, false, true], // a lead edits and assigns, but deleting stays with admins
    [false, false, false],
  ]);
});

test("members: who may invite, change roles and remove", async () => {
  as("ann");
  expect(failed(await members.inviteAction({ email: "x@x.io", role: "member" }))).toMatch(/permission/);
  expect(membersView.getMembersView(as("ann"))).toBeUndefined();

  as("adam");
  const invite = ok(await members.inviteAction({ email: "New@X.io", role: "member" }));
  expect(invite.path).toMatch(/^\/invite\/.{20,}/);
  expect(failed(await members.inviteAction({ email: "y@x.io", role: "admin" }))).toMatch(/permission/);
  expect(failed(await members.changeRoleAction({ userId: "ann", role: "admin" }))).toMatch(/permission/);
  expect(failed(await members.removeMemberAction({ userId: "ann" }))).toMatch(/permission/);
  expect(membersView.getMembersView(as("adam"))?.invitations.map((i) => i.email)).toEqual(["new@x.io"]);

  const id = invite.path.replace("/invite/", "");
  expect(membersView.invitationForLink(id)).toEqual({ email: "new@x.io", role: "member" });
  ok(await members.cancelInvitationAction({ id }));
  expect(membersView.invitationForLink(id)).toBeUndefined();

  as("owner");
  ok(await members.changeRoleAction({ userId: "bob", role: "member" }));
  expect(auth.membershipOf("bob")?.role).toBe("member");
  expect(ok(await members.removeMemberAction({ userId: "bob" })).message).toBe("Removed bob");
  expect(auth.actorFor("bob")).toBeUndefined();
});

test("assigning people: a lead on their project, not a member, and the team view says who", async () => {
  as("ann");
  expect(failed(await members.assignProjectAction({ projectId: site.id, userId: "pat", role: "lead" }))).toMatch(
    /permission/,
  );
  expect(membersView.getProjectTeamView(as("ann"), site.id)).toBeUndefined();

  as("pat");
  expect(failed(await members.assignProjectAction({ projectId: app.id, userId: "ann", role: "member" }))).toMatch(
    /permission|doesn't exist/,
  );
  const view = membersView.getProjectTeamView(as("pat"), site.id);
  expect(view?.team.map((t) => [t.name, t.role]).sort()).toEqual([
    ["ann", "member"],
    ["pat", "lead"],
  ]);
  expect(view?.candidates.map((c) => c.name)).toEqual([]); // everyone else is on it already, or reaches everything
  ok(await members.unassignProjectAction({ projectId: site.id, userId: "ann" }));
  expect(membersView.getProjectTeamView(as("pat"), site.id)?.candidates.map((c) => c.name)).toEqual(["ann"]);
  ok(await members.assignProjectAction({ projectId: site.id, userId: "ann", role: "member" }));
  expect(data.getTrackableProjects(as("ann")).map((p) => p.name)).toEqual(["Site"]);
});

test("a project owner creates projects only for clients they lead, not for ones they merely work on", async () => {
  as("pat");
  const create = (name: string, client: string) =>
    projectsActions.createProjectAction({
      name,
      client,
      planned: "",
      rate: "",
      properties: [],
      notes: "",
      billable: true,
    });
  expect(failed(await create("Sneaky other", other.id))).toMatch(/clients you lead/);
  expect(failed(await create("Sneaky internal", ""))).toMatch(/clients you lead/);
  expect(data.getClientChoices(as("pat")).map((c) => [c.name, c.canCreate])).toEqual([
    ["Other Co", false],
    ["Pat Co", true],
  ]);
  const tree = data.getClientTree(as("pat"));
  expect(tree.map((c) => [c.name, c.canCreateProject, c.canAssign])).toEqual([
    ["Other Co", false, false],
    ["Pat Co", true, true],
    ["No client", false, false],
  ]);
});

test("client team: a lead adds members, not leads; a member of the client sees all its projects", async () => {
  as("pat");
  expect(ok(await members.assignClientAction({ clientId: patCo.id, userId: "ann", role: "member" })).message).toMatch(
    /works for the client/,
  );
  expect(failed(await members.assignClientAction({ clientId: patCo.id, userId: "bob", role: "lead" }))).toMatch(
    /owner or admin/,
  );
  expect(failed(await members.assignClientAction({ clientId: other.id, userId: "bob", role: "member" }))).toMatch(
    /permission|doesn't exist/,
  );
  expect(membersView.getClientTeamView(as("pat"), patCo.id)).toMatchObject({ canMakeLeads: false });
  expect(membersView.getClientTeamView(as("ann"), patCo.id)).toBeUndefined();
  expect(membersView.getClientTeamView(as("owner"), patCo.id)).toMatchObject({ canMakeLeads: true });
  // a project made later under the client shows up for ann, and the project's team shows her "via client"
  as("pat");
  const later = ok(
    await projectsActions.createProjectAction({
      name: "Pat later",
      client: patCo.id,
      planned: "",
      rate: "",
      properties: [],
      notes: "",
      billable: true,
    }),
  );
  expect(data.getProjects(as("ann")).some((p) => p.key === later.key)).toBe(true);
  const view = membersView.getProjectTeamView(
    as("pat"),
    data.getProjects(as("pat")).find((p) => p.key === later.key)?.id as string,
  );
  expect(view?.viaClient?.map((t) => t.name)).toContain("ann");
  expect(view?.candidates.map((c) => c.name)).not.toContain("ann");
  ok(await members.unassignClientAction({ clientId: patCo.id, userId: "ann" }));
  expect(data.getProjects(as("ann")).some((p) => p.key === later.key)).toBe(false);
});

test("a project owner who creates a project leads it, and sees it at once", async () => {
  as("pat");
  const { key } = ok(
    await projectsActions.createProjectAction({
      name: "Pat's",
      client: patCo.id,
      planned: "",
      rate: "",
      properties: [],
      notes: "",
      billable: true,
    }),
  );
  const mine = data.getProjects(as("pat")).find((p) => p.key === key);
  expect([mine?.canEdit, mine?.canAssign, mine?.canDelete]).toEqual([true, true, false]);
  expect(data.getProjects(as("ann")).some((p) => p.key === key)).toBe(false);
});

test("member page: only the organization-wide assigner sees a person's access, and saves it in one go", async () => {
  // not for a client lead, a project member or a person on their own
  for (const id of ["pat", "ann"]) expect(membersView.getMemberAccessView(as(id), "ann")).toBeUndefined();
  expect(membersView.getMemberAccessView(as("owner"), "nobody")).toBeUndefined();
  // owners and admins reach everything: the view says so and has nothing to edit
  expect(membersView.getMemberAccessView(as("owner"), "adam")).toMatchObject({
    reachesEverything: true,
    clients: [],
  });

  const view = membersView.getMemberAccessView(as("owner"), "ann");
  expect(view?.clients.map((c) => c.name)).toContain("Pat Co");
  const had = Object.keys(view?.projectRoles ?? {}).length;
  const before = JSON.stringify(view);

  // a forged id or an admin as target changes nothing
  expect(
    failed(await members.setAssignmentsAction({ userId: "ann", clients: { nope: "member" }, projects: {} })),
  ).toMatch(/doesn't exist/);
  expect(
    failed(await members.setAssignmentsAction({ userId: "adam", clients: { [patCo.id]: "member" }, projects: {} })),
  ).toMatch(/reach everything/);
  expect(JSON.stringify(membersView.getMemberAccessView(as("owner"), "ann"))).toBe(before);

  // someone without the right is refused
  as("pat");
  expect(
    failed(await members.setAssignmentsAction({ userId: "ann", clients: { [patCo.id]: "member" }, projects: {} })),
  ).toMatch(/permission/);

  as("owner");
  const saved = ok(
    await members.setAssignmentsAction({
      userId: "ann",
      clients: { [patCo.id]: "member" },
      projects: { [otherProject.id]: "lead" },
    }),
  );
  expect(saved.message).toBe("ann: 2 added");
  const after = membersView.getMemberAccessView(as("owner"), "ann");
  expect(after?.clientRoles).toEqual({ [patCo.id]: "member" });
  expect(after?.projectRoles[otherProject.id]).toBe("lead");
  // the list summarizes it, and has none for those who reach everything
  const list = membersView.getMembersView(as("owner"))?.members;
  expect(list?.find((m) => m.userId === "ann")?.assigned).toEqual({ clients: 1, projects: had + 1 });
  expect(list?.find((m) => m.userId === "adam")?.assigned).toBeNull();
  // an empty save is fine
  expect(ok(await members.setAssignmentsAction({ userId: "ann", clients: {}, projects: {} })).message).toBe(
    "ann: nothing to change",
  );
});
