import { afterAll, expect, mock, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const previous = { secret: process.env.BETTER_AUTH_SECRET, url: process.env.BETTER_AUTH_URL };
process.env.TRACK_DB = join(mkdtempSync(join(tmpdir(), "track-")), "mail.db");
process.env.BETTER_AUTH_URL = "https://track.example.com/"; // a trailing slash, as people type it
afterAll(() => {
  // other test files in this process must not see accounts mode
  for (const [key, value] of [
    ["BETTER_AUTH_SECRET", previous.secret],
    ["BETTER_AUTH_URL", previous.url],
  ] as const)
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
});

mock.module("server-only", () => ({}));
mock.module("next/cache", () => ({ revalidatePath: () => undefined }));
mock.module("@/lib/auth-mode", () => ({ accountsEnabled: () => true }));

type Actor = import("@track/core").Actor;
const signedIn: { session: { actor: Actor; email: string | null; token: string | null } | null } = { session: null };
mock.module("@/lib/session", () => ({
  currentSession: async () => signedIn.session,
  requireSession: async () => signedIn.session,
}));

const { memoryMailer, MailError } = await import("@track/mail");
const outbox = memoryMailer("track <track@localhost>");
const mailState: { mailer: import("@track/mail").Mailer | undefined } = { mailer: outbox };
mock.module("@/lib/mailer", () => ({ getMailer: () => mailState.mailer }));

const core = await import("@track/core");
const { getDb, user, verification } = await import("@track/db");
const auth = await import("@track/auth");
const members = await import("@/lib/actions/members");
const membersView = await import("@/lib/members");
type ActionResult<T> = import("@/lib/action-result").ActionResult<T>;

getDb();
const ok = <T>(r: ActionResult<T>): T => {
  if (!r.ok) throw new Error(`action failed: ${r.error}`);
  return r.data;
};
const failed = <T>(r: ActionResult<T>) => {
  if (r.ok) throw new Error("action should have failed");
  return r.error;
};

const addUser = (id: string, name = id) =>
  getDb()
    .insert(user)
    .values({ id, name, email: `${id}@x.io`, createdAt: new Date(), updatedAt: new Date() })
    .run();
addUser("owner", "Olivia Owner");
auth.ensureOrganization("owner");
const asOwner = auth.actorFor("owner") as Actor;
for (const [id, role] of [
  ["adam", "admin"],
  ["ann", "member"],
] as const) {
  const invitation = auth.createInvitation({ email: `${id}@x.io`, role }, asOwner);
  addUser(id);
  auth.acceptInvitation(invitation.id, id);
}
const as = (id: string) => {
  const actor = auth.actorFor(id) as Actor;
  signedIn.session = { actor, email: `${id}@x.io`, token: id };
  return actor;
};
const idOf = (path: string) => path.replace("/invite/", "");

test("an invitation is mailed to the invited address, with the link from the configured address", async () => {
  outbox.outbox.length = 0;
  as("owner");
  const done = ok(await members.inviteAction({ email: "Newbie@Example.com", role: "project_owner" }));
  expect(done.mail).toEqual({ status: "sent" });
  expect(outbox.outbox.length).toBe(1);
  const mail = outbox.outbox[0];
  expect(mail?.to).toBe("newbie@example.com");
  expect(mail?.subject).toBe("Olivia Owner invited you to track on track");
  const link = `https://track.example.com/invite/${idOf(done.path)}`; // no double slash from the trailing one
  expect(mail?.html).toContain(link);
  expect(mail?.text).toContain(link);
  expect(mail?.text).toContain("project owner");
  expect(mail?.text).toMatch(/until \d{1,2} \w+ \d{4}/);
});

test("without mail the invitation still works and says mail is off", async () => {
  mailState.mailer = undefined;
  as("owner");
  const done = ok(await members.inviteAction({ email: "nomail@example.com", role: "member" }));
  expect(done.mail).toEqual({ status: "off" });
  expect(auth.pendingInvitation(idOf(done.path))).toBeDefined();
  mailState.mailer = outbox;
});

test("a failing mail server is reported, and the invitation stands", async () => {
  mailState.mailer = {
    send: async () => {
      throw new MailError("Couldn't send the mail: connect ECONNREFUSED 127.0.0.1:1125");
    },
  };
  as("owner");
  const done = ok(await members.inviteAction({ email: "broken@example.com", role: "member" }));
  expect(done.mail).toEqual({ status: "failed", error: "Couldn't send the mail: connect ECONNREFUSED 127.0.0.1:1125" });
  expect(membersView.getMembersView(as("owner"))?.invitations.map((i) => i.email)).toContain("broken@example.com");
  mailState.mailer = outbox;
});

test("resending sends the same link again, but only your own invitation (or anyone's for the owner)", async () => {
  outbox.outbox.length = 0;
  as("owner");
  const owners = ok(await members.inviteAction({ email: "again@example.com", role: "member" }));
  as("adam");
  const adams = ok(await members.inviteAction({ email: "adams-guest@example.com", role: "member" }));
  outbox.outbox.length = 0;

  expect(failed(await members.resendInvitationAction({ id: idOf(owners.path) }))).toMatch(/isn't open/); // not adam's
  expect(outbox.outbox.length).toBe(0);
  expect(ok(await members.resendInvitationAction({ id: idOf(adams.path) })).mail).toEqual({ status: "sent" });
  as("owner");
  expect(ok(await members.resendInvitationAction({ id: idOf(adams.path) })).mail).toEqual({ status: "sent" }); // the owner may
  expect(outbox.outbox.map((m) => m.to)).toEqual(["adams-guest@example.com", "adams-guest@example.com"]);
  expect(outbox.outbox[0]?.text).toContain(idOf(adams.path)); // the same link

  await members.cancelInvitationAction({ id: idOf(adams.path) });
  expect(failed(await members.resendInvitationAction({ id: idOf(adams.path) }))).toMatch(/isn't open/);
  expect(failed(await members.resendInvitationAction({ id: "nope" }))).toMatch(/isn't open/);
});

test("somebody who may not invite can't trigger a mail", async () => {
  outbox.outbox.length = 0;
  as("ann");
  expect(failed(await members.inviteAction({ email: "x@example.com", role: "member" }))).toMatch(/permission/);
  expect(failed(await members.resendInvitationAction({ id: "whatever" }))).toMatch(/permission/);
  expect(outbox.outbox.length).toBe(0);
});

test("an inviter can send 20 invitation mails an hour; the 21st is created but not mailed, and the hour renews", async () => {
  outbox.outbox.length = 0;
  getDb().delete(verification).run();
  as("adam");
  for (let i = 0; i < auth.INVITATION_MAILS_PER_HOUR; i++)
    expect(ok(await members.inviteAction({ email: `bulk${i}@example.com`, role: "member" })).mail.status).toBe("sent");
  const over = ok(await members.inviteAction({ email: "bulk-over@example.com", role: "member" }));
  expect(over.mail.status).toBe("failed");
  expect((over.mail as { error: string }).error).toContain("20 invitation mails");
  expect(auth.pendingInvitation(idOf(over.path))).toBeDefined(); // the link still works
  expect(outbox.outbox.length).toBe(auth.INVITATION_MAILS_PER_HOUR);

  // somebody else has their own hour
  as("owner");
  expect(ok(await members.inviteAction({ email: "owner-bulk@example.com", role: "member" })).mail.status).toBe("sent");

  // after the hour
  getDb()
    .update(verification)
    .set({ expiresAt: new Date(Date.now() - 1000) })
    .run();
  as("adam");
  expect(ok(await members.inviteAction({ email: "bulk-later@example.com", role: "member" })).mail.status).toBe("sent");
  expect(core.can(auth.actorFor("adam") as Actor, "member:invite")).toBe(true);
});
