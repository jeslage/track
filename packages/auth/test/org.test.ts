import { expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.TRACK_DB = join(mkdtempSync(join(tmpdir(), "track-")), "t.db");
const { useBunSqlite } = await import("@track/db/bun");
const {
  getDb,
  invitation,
  member,
  organization: organizationTable,
  clientMembers,
  deviceCode,
  projectMembers,
  projects,
  session,
  user,
} = await import("@track/db");
const core = await import("@track/core");
const { eq } = await import("drizzle-orm");
const org = await import("../src");

type Actor = import("@track/core").Actor;
type Role = import("@track/core").Role;
type MemberRow = import("../src").MemberRow;

useBunSqlite();
getDb();

const BASE = "http://localhost:3778";
const PASSWORD = "correct horse battery";
const auth = org.createAuth({
  secret: "test-secret-test-secret-test-secret-123456",
  baseUrl: BASE,
  ipHeader: "x-test-ip",
  onOwnerCreated: (id) => void org.ensureOrganization(id),
});
const signUp = (email: string, invitationId?: string, headers: Record<string, string> = {}) =>
  auth.api.signUpEmail({
    body: { name: email.split("@")[0] as string, email, password: PASSWORD },
    headers: new Headers({ ...(invitationId ? { [org.INVITATION_HEADER]: invitationId } : {}), ...headers }),
  });

const owner = (await signUp("owner@example.com")).user;
const ownerActor = org.actorFor(owner.id) as Actor;
const invite = (email: string, role: Role = "member", by: Actor = ownerActor) =>
  org.createInvitation({ email, role }, by);
const project = (name: string) => core.createProject({ name }, ownerActor);

test("the first account is the owner of the organization, and acts with every permission", () => {
  expect(org.membershipOf(owner.id)).toMatchObject({ role: "owner", userId: owner.id });
  expect(org.ensureOrganization(owner.id)).toBe(org.membershipOf(owner.id)?.orgId as string); // idempotent
  expect(getDb().select().from(member).all().length).toBe(1);
  expect(ownerActor.permissions.has("member:manage")).toBe(true);
  expect(ownerActor.assigned).toBe("all");
});

test("nobody signs up without an invitation, however they ask", async () => {
  await expect(signUp("nobody@example.com")).rejects.toThrow("by invitation");
  await expect(signUp("nobody@example.com", "not-an-invitation")).rejects.toThrow("by invitation");
  expect(org.userCount()).toBe(1);
});

test("an invitation works for its email only, once, and gives the invited role", async () => {
  const inv = invite("Ann@Example.com", "member");
  expect(inv.email).toBe("ann@example.com");
  await expect(signUp("mallory@example.com", inv.id)).rejects.toThrow("by invitation"); // another email
  expect(org.pendingInvitation(inv.id)).toBeDefined(); // a failed attempt doesn't use it up

  const ann = (await signUp("ann@example.com", inv.id)).user;
  expect(org.membershipOf(ann.id)).toMatchObject({ role: "member", orgId: org.membershipOf(owner.id)?.orgId });
  expect(org.pendingInvitation(inv.id)).toBeUndefined();
  await expect(signUp("ann@example.com", inv.id)).rejects.toThrow(); // used twice
  await expect(signUp("again@example.com", inv.id)).rejects.toThrow("by invitation");
  const annActor = org.actorFor(ann.id) as Actor;
  expect([...annActor.permissions].sort()).toEqual(["entry:track"]);
});

test("an expired or canceled invitation is as good as none", async () => {
  const old = invite("old@example.com");
  getDb()
    .update(invitation)
    .set({ expiresAt: new Date(Date.now() - 1000) })
    .where(eq(invitation.id, old.id))
    .run();
  await expect(signUp("old@example.com", old.id)).rejects.toThrow("by invitation");

  const canceled = invite("canceled@example.com");
  org.cancelInvitation(canceled.id, ownerActor);
  await expect(signUp("canceled@example.com", canceled.id)).rejects.toThrow("by invitation");

  const first = invite("again@example.com");
  const second = invite("again@example.com"); // a new link replaces the earlier one
  expect(org.pendingInvitation(first.id)).toBeUndefined();
  expect(org.pendingInvitation(second.id)).toBeDefined();
  expect(org.listInvitations(ownerActor).map((i) => i.id)).toContain(second.id);
});

test("who may invite whom", async () => {
  const bob = (await signUp("bob@example.com", invite("bob@example.com", "member").id)).user;
  const adminUser = (await signUp("admin@example.com", invite("admin@example.com", "admin").id)).user;
  const admin = org.actorFor(adminUser.id) as Actor;
  const bobActor = org.actorFor(bob.id) as Actor;
  expect(() => invite("x@example.com", "member", bobActor)).toThrow(/permission/);
  expect(() => invite("x@example.com", "owner")).toThrow(/one owner/);
  expect(() => invite("x@example.com", "admin", admin)).toThrow(/permission/); // only the owner makes admins
  expect(invite("y@example.com", "member", admin).role).toBe("member");
  expect(() => invite("bob@example.com")).toThrow(/already an account/);
  expect(() => invite("not an email")).toThrow(/valid email/);
});

test("an actor's projects come from the assignments, and owners and admins reach everything", async () => {
  const carl = (await signUp("carl@example.com", invite("carl@example.com").id)).user;
  const [a, b] = [project("Proj A"), project("Proj B")];
  getDb()
    .insert(projectMembers)
    .values([
      { projectId: a.id, userId: carl.id, role: "lead" },
      { projectId: b.id, userId: carl.id, role: "member" },
    ])
    .run();
  const actor = org.actorFor(carl.id) as Actor;
  expect(actor.assigned).toEqual(new Set([a.id, b.id]));
  expect(actor.led).toEqual(new Set([a.id]));
  expect(core.can(actor, "project:update", { projectId: a.id })).toBe(true);
  expect(core.can(actor, "project:update", { projectId: b.id })).toBe(false);
  expect(core.listProjects(false, actor).map((p) => p.name)).toEqual(["Proj A", "Proj B"]);
  expect(org.actorFor("nobody")).toBeUndefined();
});

test("working for a client reaches all its projects, later ones too, and leading it leads them", async () => {
  const eve = (await signUp("eve@example.com", invite("eve@example.com", "member").id)).user;
  const acme = core.createClient({ name: "Eve Co" }, ownerActor);
  const first = core.createProject({ name: "Eve one", clientId: acme.id }, ownerActor);
  getDb().insert(clientMembers).values({ clientId: acme.id, userId: eve.id, role: "lead" }).run();
  const later = core.createProject({ name: "Eve later", clientId: acme.id }, ownerActor);
  const elsewhere = project("Elsewhere");
  const actor = org.actorFor(eve.id) as Actor;
  expect(actor.assigned).toEqual(new Set([first.id, later.id]));
  expect(actor.led).toEqual(new Set([first.id, later.id]));
  expect(actor.assignedClients).toEqual(new Set([acme.id]));
  expect(actor.ledClients).toEqual(new Set([acme.id]));
  expect(core.canCreateProject(actor, acme.id)).toBe(true);
  expect(core.canCreateProject(actor, null)).toBe(false);
  expect(core.can(actor, "project:update", { projectId: elsewhere.id })).toBe(false);
  // removing the person takes the client assignment with them
  org.removeMember(eve.id, ownerActor);
  expect(getDb().select().from(clientMembers).where(eq(clientMembers.userId, eve.id)).all()).toEqual([]);
});

test("removing a member ends their logins and assignments, keeps their time, and lets them be invited again", async () => {
  const dan = (await signUp("dan@example.com", invite("dan@example.com").id)).user;
  const proj = project("Dan's project");
  getDb().insert(projectMembers).values({ projectId: proj.id, userId: dan.id }).run();
  const danActor = org.actorFor(dan.id) as Actor;
  core.addEntry(
    { projectId: proj.id, startedAt: new Date(Date.now() - 7_200_000), endedAt: new Date(Date.now() - 3_600_000) },
    danActor,
  );
  expect(getDb().select().from(session).where(eq(session.userId, dan.id)).all().length).toBeGreaterThan(0);

  expect(() => org.removeMember(dan.id, danActor)).toThrow(/permission/);
  org.removeMember(dan.id, ownerActor);
  expect(getDb().select().from(session).where(eq(session.userId, dan.id)).all()).toEqual([]);
  expect(getDb().select().from(projectMembers).where(eq(projectMembers.userId, dan.id)).all()).toEqual([]);
  expect(org.membershipOf(dan.id)).toBeUndefined();
  expect(org.actorFor(dan.id)).toBeUndefined();
  expect(getDb().select().from(user).where(eq(user.id, dan.id)).all()).toEqual([]);
  // the time already tracked stays
  expect(
    core.entriesBetween(new Date(0), new Date(Date.now() + 1e9), ownerActor).some((e) => e.userId === dan.id),
  ).toBe(true);
  // and the same person can be invited again
  const back = (await signUp("dan@example.com", invite("dan@example.com").id)).user;
  expect(org.membershipOf(back.id)?.role).toBe("member");
});

test("the owner can't be removed or demoted, nobody removes themselves, roles change", async () => {
  const adminUser = org.listMembers().find((m) => m.role === "admin") as MemberRow;
  const admin = org.actorFor(adminUser.userId) as Actor;
  expect(() => org.removeMember(owner.id, admin)).toThrow(/permission/);
  expect(() => org.removeMember(owner.id, ownerActor)).toThrow(/yourself/);
  const manager: Actor = {
    ...admin,
    userId: "someone-else",
    permissions: new Set([...admin.permissions, "member:manage"]),
  };
  expect(() => org.removeMember(owner.id, manager)).toThrow(/owner can't be removed/); // not even by a manager
  expect(() => org.changeRole(owner.id, "member", ownerActor)).toThrow(/owner's role/);
  expect(() => org.changeRole(adminUser.userId, "owner", ownerActor)).toThrow(/one owner/);
  org.changeRole(adminUser.userId, "member", ownerActor);
  expect(org.membershipOf(adminUser.userId)?.role).toBe("member");
  expect(() => org.removeMember("ghost", ownerActor)).toThrow(/isn't a member/);
});

test("promoting a member to admin sends them every project again, though their cursor is past them", () => {
  core.useSyncRole({ kind: "server", userId: owner.id, orgId: org.membershipOf(owner.id)?.orgId as string });
  try {
    const seqOf = (id: string) => getDb().select().from(projects).where(eq(projects.id, id)).get()?.serverSeq as number;
    const p = project("Promotion project");
    const before = seqOf(p.id);
    const someone = org.listMembers().find((m) => m.role === "member") as MemberRow;
    org.changeRole(someone.userId, "admin", ownerActor);
    expect(seqOf(p.id)).toBeGreaterThan(before);
    const again = seqOf(p.id);
    org.changeRole(someone.userId, "member", ownerActor); // demoting changes nothing to send
    expect(seqOf(p.id)).toBe(again);
  } finally {
    core.useSyncRole({ kind: "client" });
  }
});

test("an admin sees, cancels and replaces only their own invitations, not the owner's", () => {
  const adminUser = org.listMembers().find((m) => m.email === "admin@example.com") as MemberRow;
  // (demoted to member by an earlier test, so give them the invite right again as an admin)
  org.changeRole(adminUser.userId, "admin", ownerActor);
  const admin = org.actorFor(adminUser.userId) as Actor;
  const ownersInvite = invite("owners-guest@example.com", "admin");
  const adminsInvite = invite("admins-guest@example.com", "member", admin);

  const adminSees = org.listInvitations(admin).map((i) => i.id);
  expect(adminSees).toContain(adminsInvite.id);
  expect(adminSees).not.toContain(ownersInvite.id);
  expect(org.listInvitations(ownerActor).map((i) => i.id)).toEqual(
    expect.arrayContaining([ownersInvite.id, adminsInvite.id]),
  );

  org.cancelInvitation(ownersInvite.id, admin); // not theirs: nothing happens
  expect(org.pendingInvitation(ownersInvite.id)).toBeDefined();
  expect(() => invite("owners-guest@example.com", "member", admin)).toThrow(/already invited/);
  expect(org.pendingInvitation(ownersInvite.id)).toBeDefined();

  org.cancelInvitation(adminsInvite.id, admin);
  expect(org.pendingInvitation(adminsInvite.id)).toBeUndefined();
  const replaced = invite("owners-guest@example.com", "member"); // the owner may replace anybody's
  expect(org.pendingInvitation(replaced.id)).toBeDefined();
});

test("an invitation can only be for an address the mail layer reads the same way", () => {
  for (const email of ["victim(x)@x.com", "a@b.io,c@d.io", "Ann <a@b.io>", "a@b"])
    expect(() => invite(email)).toThrow(/valid email/);
});

test("the organization's reporting zone starts as the server's, and owners and admins may change it", async () => {
  expect(org.organizationZone()).toBe(core.systemZone());
  org.setOrganizationZone("America/New_York", ownerActor);
  expect(org.organizationZone()).toBe("America/New_York");

  const admin = (await signUp("zone-admin@example.com", invite("zone-admin@example.com", "admin").id)).user;
  org.setOrganizationZone("Europe/Berlin", org.actorFor(admin.id) as Actor);
  expect(org.organizationZone()).toBe("Europe/Berlin");

  const member = (await signUp("zone-member@example.com", invite("zone-member@example.com", "member").id)).user;
  expect(() => org.setOrganizationZone("Asia/Tokyo", org.actorFor(member.id) as Actor)).toThrow(
    /change the organization/,
  );
  expect(org.organizationZone()).toBe("Europe/Berlin");
  expect(() => org.setOrganizationZone("Mars/Olympus", ownerActor)).toThrow(/isn't a time zone/);
});

test("an organization from before time zones is given the server's zone, and a bad stored one is ignored", () => {
  const db = getDb();
  db.update(organizationTable).set({ timezone: null }).run();
  org.ensureOrganization(owner.id);
  expect(org.organizationZone()).toBe(core.systemZone());
  db.update(organizationTable).set({ timezone: "Mars/Olympus" }).run();
  expect(org.organizationZone()).toBe(core.systemZone());
  org.setOrganizationZone("Europe/Berlin", ownerActor);
});

test("a person sets their own display zone, and null goes back to the browser's", () => {
  expect(org.userZone(owner.id)).toBeUndefined();
  org.setUserZone(owner.id, "Asia/Tokyo");
  expect(org.userZone(owner.id)).toBe("Asia/Tokyo");
  expect(() => org.setUserZone(owner.id, "nope")).toThrow(/isn't a time zone/);
  org.setUserZone(owner.id, null);
  expect(org.userZone(owner.id)).toBeUndefined();
});

test("what a removed member started doesn't outlive them: their invitations and uncollected device logins go", async () => {
  const gail = (await signUp("gail@example.com", invite("gail@example.com", "admin").id)).user;
  const gailActor = org.actorFor(gail.id) as Actor;
  const pending = invite("accomplice@example.com", "member", gailActor);
  expect(org.pendingInvitation(pending.id)).toBeDefined();
  getDb()
    .insert(deviceCode)
    .values({
      id: "dc-gail",
      deviceCode: "dc-gail",
      userCode: "GAIL0001",
      userId: gail.id,
      expiresAt: new Date(Date.now() + 600_000),
      status: "approved",
    })
    .run();

  org.removeMember(gail.id, ownerActor);
  expect(org.pendingInvitation(pending.id)).toBeUndefined();
  await expect(signUp("accomplice@example.com", pending.id)).rejects.toThrow("by invitation");
  expect(getDb().select().from(deviceCode).where(eq(deviceCode.userId, gail.id)).all()).toEqual([]);
});
