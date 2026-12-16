import { randomBytes, randomUUID } from "node:crypto";
import {
  type Actor,
  assertCan,
  can,
  isRole,
  isZone,
  permissionsForRole,
  type Role,
  reachesEverything,
  redeliver,
  systemZone,
  TrackError,
  type Zone,
} from "@track/core";
import {
  account,
  clientMembers,
  type Db,
  deviceCode,
  getDb,
  invitation,
  member,
  organization,
  projectMembers,
  projects,
  session,
  user,
  verification,
} from "@track/db";
import { and, asc, eq, gt, inArray, lt } from "drizzle-orm";

/**
 * The organization of a server and its members, written by us rather than through Better Auth's organization plugin:
 * the plugin's accept-invitation isn't atomic on our synchronous driver, and we need the sign-up gate, the removal
 * that ends sessions, and the actor with its project scope in any case. The tables are the plugin's, so adopting it
 * later changes no data. One organization per server.
 */
const INVITATION_DAYS = 7;
export const INVITATION_HEADER = "x-track-invitation";

export type Membership = { memberId: string; orgId: string; userId: string; role: Role };

const asRole = (value: string | null): Role => (isRole(value) ? value : "member");

/** The server's organization, created on first use, with the owner as its owner. Idempotent; returns its id. */
export function ensureOrganization(ownerUserId: string, db: Db = getDb()): string {
  return db.transaction((tx) => {
    let org = tx.select().from(organization).orderBy(asc(organization.createdAt)).get();
    if (!org)
      org = tx
        .insert(organization)
        .values({ id: randomUUID(), name: "track", slug: "track", timezone: systemZone(), createdAt: new Date() })
        .returning()
        .get();
    // An organization from before time zones keeps cutting its reports where it always did: in the server's zone.
    if (!org.timezone) {
      tx.update(organization).set({ timezone: systemZone() }).where(eq(organization.id, org.id)).run();
      org = { ...org, timezone: systemZone() };
    }
    const existing = tx
      .select()
      .from(member)
      .where(and(eq(member.organizationId, org.id), eq(member.userId, ownerUserId)))
      .get();
    if (!existing)
      tx.insert(member)
        .values({ id: randomUUID(), organizationId: org.id, userId: ownerUserId, role: "owner", createdAt: new Date() })
        .run();
    return org.id;
  });
}

/** Where a person belongs, or undefined when they are no member (then they can do nothing). */
export function membershipOf(userId: string, db: Db = getDb()): Membership | undefined {
  const row = db.select().from(member).where(eq(member.userId, userId)).get();
  return row && { memberId: row.id, orgId: row.organizationId, userId: row.userId, role: asRole(row.role) };
}

export type MemberRow = Membership & { name: string; email: string };

export function listMembers(db: Db = getDb()): MemberRow[] {
  return db
    .select({ m: member, name: user.name, email: user.email })
    .from(member)
    .innerJoin(user, eq(user.id, member.userId))
    .orderBy(asc(member.createdAt), asc(member.id))
    .all()
    .map(({ m, name, email }) => ({
      memberId: m.id,
      orgId: m.organizationId,
      userId: m.userId,
      role: asRole(m.role),
      name,
      email,
    }));
}

/**
 * Who a member is for core: the role's permissions, and which projects they work on and lead. Owners and admins reach
 * every project; anyone else only those they were assigned to (`project_members`). Undefined for a non-member.
 */
export function actorFor(userId: string, db: Db = getDb()): Actor | undefined {
  const membership = membershipOf(userId, db);
  if (!membership) return undefined;
  const rows = db
    .select({ projectId: projectMembers.projectId, role: projectMembers.role })
    .from(projectMembers)
    .where(eq(projectMembers.userId, userId))
    .all();
  const clientRows = db
    .select({ clientId: clientMembers.clientId, role: clientMembers.role })
    .from(clientMembers)
    .where(eq(clientMembers.userId, userId))
    .all();
  // Working for a client reaches all its projects, resolved here on every request so a project made later is included.
  const viaClient = clientRows.length
    ? db
        .select({ id: projects.id, clientId: projects.clientId })
        .from(projects)
        .where(
          inArray(
            projects.clientId,
            clientRows.map((r) => r.clientId),
          ),
        )
        .all()
    : [];
  const ledClients = new Set(clientRows.filter((r) => r.role === "lead").map((r) => r.clientId));
  return {
    userId,
    orgId: membership.orgId,
    permissions: permissionsForRole(membership.role),
    assigned: reachesEverything(membership.role)
      ? "all"
      : new Set([...rows.map((r) => r.projectId), ...viaClient.map((p) => p.id)]),
    led: new Set([
      ...rows.filter((r) => r.role === "lead").map((r) => r.projectId),
      ...viaClient.filter((p) => p.clientId && ledClients.has(p.clientId)).map((p) => p.id),
    ]),
    assignedClients: new Set(clientRows.map((r) => r.clientId)),
    ledClients,
  };
}

const normalizeEmail = (email: string) => email.trim().toLowerCase();

export type Invitation = typeof invitation.$inferSelect;

/**
 * A link for somebody to join. The invitation's id is the secret (long and random); whoever has the link and signs
 * up with this email gets the role. A new invitation for the same email replaces the earlier pending one.
 * Only an owner may invite admins; nobody is invited as owner.
 */
export function createInvitation(input: { email: string; role: Role }, actor: Actor, db: Db = getDb()): Invitation {
  assertCan(actor, "member:invite");
  if (input.role === "owner")
    throw new TrackError("There is one owner. Invite an admin instead.", { code: "invitation.oneOwner" });
  if (input.role === "admin") assertCan(actor, "member:manage");
  const membership = actor.userId ? membershipOf(actor.userId, db) : undefined;
  if (!membership) throw new TrackError("Only members can invite people.", { code: "invitation.membersOnly" });
  const email = normalizeEmail(input.email);
  // the same characters the mail layer accepts, so the address invited is the address mailed
  if (!/^[^\s@<>"',;()\\]+@[^\s@<>"',;()\\]+\.[^\s@<>"',;()\\]+$/.test(email))
    throw new TrackError("Enter a valid email address.", { code: "email.invalid" });
  return db.transaction((tx) => {
    if (tx.select({ id: user.id }).from(user).where(eq(user.email, email)).get())
      throw new TrackError("There is already an account with that email.", { code: "invitation.accountExists" });
    // A new link replaces the earlier one for that address, but not somebody else's (unless you manage members).
    const earlier = tx
      .select()
      .from(invitation)
      .where(and(eq(invitation.email, email), eq(invitation.status, "pending")))
      .all();
    if (earlier.some((i) => i.inviterId !== membership.userId) && !can(actor, "member:manage"))
      throw new TrackError("Somebody else already invited that address.", { code: "invitation.invitedByOther" });
    tx.update(invitation)
      .set({ status: "canceled" })
      .where(and(eq(invitation.email, email), eq(invitation.status, "pending")))
      .run();
    return tx
      .insert(invitation)
      .values({
        id: randomBytes(24).toString("base64url"),
        organizationId: membership.orgId,
        email,
        role: input.role,
        inviterId: membership.userId,
        expiresAt: new Date(Date.now() + INVITATION_DAYS * 86_400_000),
      })
      .returning()
      .get();
  });
}

/** Open invitations: the ones the actor made, or all of them for someone who manages members (the owner). */
export function listInvitations(actor: Actor, db: Db = getDb()): Invitation[] {
  assertCan(actor, "member:invite");
  const all = can(actor, "member:manage");
  return db
    .select()
    .from(invitation)
    .where(
      and(
        eq(invitation.status, "pending"),
        gt(invitation.expiresAt, new Date()),
        all || actor.userId === null ? undefined : eq(invitation.inviterId, actor.userId),
      ),
    )
    .orderBy(asc(invitation.createdAt))
    .all();
}

/** A pending, unexpired invitation, or undefined (used, canceled, expired or unknown: the same answer). */
export function pendingInvitation(id: string, db: Db = getDb()): Invitation | undefined {
  const found = db
    .select()
    .from(invitation)
    .where(and(eq(invitation.id, id), eq(invitation.status, "pending")))
    .get();
  return found && found.expiresAt.getTime() > Date.now() ? found : undefined;
}

export function cancelInvitation(id: string, actor: Actor, db: Db = getDb()) {
  assertCan(actor, "member:invite");
  db.update(invitation)
    .set({ status: "canceled" })
    .where(
      and(
        eq(invitation.id, id),
        eq(invitation.status, "pending"),
        // your own, or anyone's if you manage members
        can(actor, "member:manage") || actor.userId === null ? undefined : eq(invitation.inviterId, actor.userId),
      ),
    )
    .run();
}

/**
 * Called once the invited person's account exists: they become a member with the invited role and the invitation is
 * used up, together. Returns false when the invitation was already used (nothing is joined then).
 */
export function acceptInvitation(id: string, userId: string, db: Db = getDb()): boolean {
  return db.transaction((tx) => {
    const used = tx
      .update(invitation)
      .set({ status: "accepted" })
      .where(and(eq(invitation.id, id), eq(invitation.status, "pending")))
      .returning()
      .get();
    if (!used) return false;
    tx.insert(member)
      .values({
        id: randomUUID(),
        organizationId: used.organizationId,
        userId,
        role: asRole(used.role),
        createdAt: new Date(),
      })
      .run();
    return true;
  });
}

/**
 * Takes a person out of the organization: their account, logins (so every device stops syncing at once) and project
 * assignments go. Their entries stay, so the time already tracked still counts. The owner can't be removed, and
 * nobody removes themselves (that would leave the organization without a way in). They can be invited again.
 */
export function removeMember(userId: string, actor: Actor, db: Db = getDb()) {
  assertCan(actor, "member:manage");
  if (userId === actor.userId) throw new TrackError("You can't remove yourself.", { code: "member.removeSelf" });
  const target = membershipOf(userId, db);
  if (!target) throw new TrackError("That person isn't a member.", { code: "member.notMember" });
  if (target.role === "owner") throw new TrackError("The owner can't be removed.", { code: "member.ownerRemove" });
  db.transaction((tx) => {
    tx.delete(session).where(eq(session.userId, userId)).run();
    // What they started doesn't outlive them: a `track login` they approved but nobody collected (no foreign key on
    // `device_code`), and invitations they sent (the foreign key cascades too, but this doesn't depend on it).
    tx.delete(deviceCode).where(eq(deviceCode.userId, userId)).run();
    tx.delete(invitation).where(eq(invitation.inviterId, userId)).run();
    tx.delete(projectMembers).where(eq(projectMembers.userId, userId)).run();
    tx.delete(clientMembers).where(eq(clientMembers.userId, userId)).run();
    tx.delete(member).where(eq(member.userId, userId)).run();
    tx.delete(account).where(eq(account.userId, userId)).run();
    tx.delete(user).where(eq(user.id, userId)).run();
  });
}

export function changeRole(userId: string, role: Role, actor: Actor, db: Db = getDb()) {
  assertCan(actor, "member:manage");
  if (role === "owner") throw new TrackError("There is one owner.", { code: "member.oneOwner" });
  const target = membershipOf(userId, db);
  if (!target) throw new TrackError("That person isn't a member.", { code: "member.notMember" });
  if (target.role === "owner") throw new TrackError("The owner's role can't be changed.", { code: "member.ownerRole" });
  db.update(member).set({ role }).where(eq(member.userId, userId)).run();
  // Becoming an admin reaches every project, which a pull cursor that is past them would never deliver.
  if (reachesEverything(role) && !reachesEverything(target.role)) redeliver(userId, "all", db);
}

/** The organization's name, for the mail an invitation sends. */
export function organizationName(db: Db = getDb()): string {
  return (
    db.select({ name: organization.name }).from(organization).orderBy(asc(organization.createdAt)).get()?.name ??
    "track"
  );
}

/** What to call a person: their name, else their email. */
export function memberName(userId: string, db: Db = getDb()): string {
  const row = db.select({ name: user.name, email: user.email }).from(user).where(eq(user.id, userId)).get();
  return row ? row.name || row.email : "Someone";
}

/** The invitation to send again: open, and yours (or anyone's if you manage members). */
export function invitationToResend(id: string, actor: Actor, db: Db = getDb()): Invitation {
  assertCan(actor, "member:invite");
  const found = pendingInvitation(id, db);
  if (!found || (found.inviterId !== actor.userId && !can(actor, "member:manage")))
    throw new TrackError("That invitation isn't open any more.", { code: "invitation.closed" });
  return found;
}

/** Most invitation mails one person can send an hour: a hijacked admin account can't be used to spam. */
export const INVITATION_MAILS_PER_HOUR = 20;

/**
 * Counts one invitation mail against the sender's hour, or throws when they have used it up. The count lives in the
 * `verification` table (Better Auth's own scratch table, cleaned of expired rows here), so it survives a restart and is
 * shared by every process on the database.
 */
export function reserveInvitationMail(actor: Actor, db: Db = getDb()) {
  assertCan(actor, "member:invite");
  if (actor.userId === null) return;
  const identifier = `invite-mail:${actor.userId}`;
  const now = new Date();
  db.transaction((tx) => {
    tx.delete(verification)
      .where(and(eq(verification.identifier, identifier), lt(verification.expiresAt, now)))
      .run();
    const used = tx
      .select({ id: verification.id })
      .from(verification)
      .where(eq(verification.identifier, identifier))
      .all().length;
    if (used >= INVITATION_MAILS_PER_HOUR)
      throw new TrackError(
        `You've sent ${INVITATION_MAILS_PER_HOUR} invitation mails in the last hour. Copy the link and send it yourself, or wait a little.`,
        { code: "invitation.mailLimit", params: { count: INVITATION_MAILS_PER_HOUR } },
      );
    tx.insert(verification)
      .values({
        id: randomUUID(),
        identifier,
        value: "",
        expiresAt: new Date(now.getTime() + 3_600_000),
        createdAt: now,
        updatedAt: now,
      })
      .run();
  });
}

/** The address of an account. */
export function emailOf(userId: string, db: Db = getDb()): string | undefined {
  return db.select({ email: user.email }).from(user).where(eq(user.id, userId)).get()?.email;
}

/** The zone team reports and exports cut days and months in; the server's zone until someone sets one. */
export function organizationZone(db: Db = getDb()): Zone {
  const stored = db
    .select({ zone: organization.timezone })
    .from(organization)
    .orderBy(asc(organization.createdAt))
    .get();
  return isZone(stored?.zone) ? stored.zone : systemZone();
}

/** Sets the organization's reporting zone. Moves entries between report months, so it takes `org:update`. */
export function setOrganizationZone(zone: string, actor: Actor, db: Db = getDb()) {
  assertCan(actor, "org:update");
  if (!isZone(zone))
    throw new TrackError(`'${zone}' isn't a time zone. Use a name like Europe/Berlin.`, {
      code: "zone.invalid",
      params: { zone },
    });
  const org = db.select({ id: organization.id }).from(organization).orderBy(asc(organization.createdAt)).get();
  if (!org) throw new TrackError("There is no organization yet.", { code: "org.missing" });
  db.update(organization).set({ timezone: zone }).where(eq(organization.id, org.id)).run();
}

/** The zone a person chose to see their times in, or undefined when they follow their browser. */
export function userZone(userId: string, db: Db = getDb()): Zone | undefined {
  const stored = db.select({ zone: user.timezone }).from(user).where(eq(user.id, userId)).get()?.zone;
  return isZone(stored) ? stored : undefined;
}

/** A person's own display zone; null goes back to following the browser. Nobody else's. */
export function setUserZone(userId: string, zone: string | null, db: Db = getDb()) {
  if (zone !== null && !isZone(zone))
    throw new TrackError(`'${zone}' isn't a time zone. Use a name like Europe/Berlin.`, {
      code: "zone.invalid",
      params: { zone },
    });
  db.update(user).set({ timezone: zone }).where(eq(user.id, userId)).run();
}

/** The dashboard theme a person chose (an opaque id; the dashboard validates it), or undefined for the default. */
export function userTheme(userId: string, db: Db = getDb()): string | undefined {
  return db.select({ theme: user.theme }).from(user).where(eq(user.id, userId)).get()?.theme ?? undefined;
}

/** The dashboard layout a person arranged (JSON; the dashboard validates it), or undefined for the default. */
export function userDashboard(userId: string, db: Db = getDb()): string | undefined {
  return db.select({ dashboard: user.dashboard }).from(user).where(eq(user.id, userId)).get()?.dashboard ?? undefined;
}

/** A person's own dashboard layout; null goes back to the default. Nobody else's. */
export function setUserDashboard(userId: string, dashboard: string | null, db: Db = getDb()) {
  db.update(user).set({ dashboard }).where(eq(user.id, userId)).run();
}

/** The projects a person pinned (JSON list of project ids; the dashboard validates it), or undefined for none. */
export function userPinned(userId: string, db: Db = getDb()): string | undefined {
  return db.select({ pinned: user.pinned }).from(user).where(eq(user.id, userId)).get()?.pinned ?? undefined;
}

/** A person's own pinned projects; null clears them. Nobody else's. */
export function setUserPinned(userId: string, pinned: string | null, db: Db = getDb()) {
  db.update(user).set({ pinned }).where(eq(user.id, userId)).run();
}

/** The dashboard language a person chose (a code; the dashboard validates it), or undefined for automatic. */
export function userLocale(userId: string, db: Db = getDb()): string | undefined {
  return db.select({ locale: user.locale }).from(user).where(eq(user.id, userId)).get()?.locale ?? undefined;
}

/** A person's own language; null goes back to automatic. Nobody else's. */
export function setUserLocale(userId: string, locale: string | null, db: Db = getDb()) {
  db.update(user).set({ locale }).where(eq(user.id, userId)).run();
}

/** A person's own theme; null goes back to the default. Nobody else's. */
export function setUserTheme(userId: string, theme: string | null, db: Db = getDb()) {
  db.update(user).set({ theme }).where(eq(user.id, userId)).run();
}
