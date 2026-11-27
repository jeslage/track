import { afterAll, expect, mock, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const previous = process.env.BETTER_AUTH_URL;
process.env.TRACK_DB = join(mkdtempSync(join(tmpdir(), "track-")), "link.db");
process.env.BETTER_AUTH_URL = "https://track.example.com";
afterAll(() => {
  if (previous === undefined) delete process.env.BETTER_AUTH_URL;
  else process.env.BETTER_AUTH_URL = previous;
  delete process.env.TRACK_SMTP_URL;
  delete process.env.TRACK_MAIL_FROM;
});
process.env.TRACK_SMTP_URL = "smtp://localhost:1"; // only so `mailEnabled()` is true: sending goes to the fake mailer
process.env.TRACK_MAIL_FROM = "track <track@localhost>";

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

const { getDb, user, verification } = await import("@track/db");
const auth = await import("@track/auth");
const account = await import("@/lib/actions/account");
getDb();

getDb()
  .insert(user)
  .values({ id: "ann", name: "Ann", email: "ann@x.io", createdAt: new Date(), updatedAt: new Date() })
  .run();
auth.ensureOrganization("ann");
const bobsInvite = auth.createInvitation({ email: "bob@x.io", role: "member" }, auth.actorFor("ann") as Actor);
getDb()
  .insert(user)
  .values({ id: "bob", name: "Bob", email: "bob@x.io", createdAt: new Date(), updatedAt: new Date() })
  .run();
auth.acceptInvitation(bobsInvite.id, "bob");

const as = (id: string) => {
  signedIn.session = { actor: auth.actorFor(id) as Actor, email: `${id}@x.io`, token: id };
};
const forgetGap = () =>
  getDb()
    .update(verification)
    .set({ createdAt: new Date(Date.now() - 10 * 60_000) })
    .run();

test("it mails the signed-in person's own address a link to choose a new password", async () => {
  as("ann");
  const result = await account.emailPasswordLinkAction();
  expect(result).toEqual({ ok: true, data: { message: "A link is on its way to ann@x.io" } });
  expect(outbox.outbox.length).toBe(1);
  const mail = outbox.outbox[0];
  expect(mail?.to).toBe("ann@x.io");
  const link = mail?.text.match(/https:\/\/track\.example\.com\/reset-password\?token=[\w-]+/)?.[0] ?? "";
  expect(link).not.toBe("");
  expect(mail?.html).toContain(link);
  // the token in it is a live one-time token of Ann's, and Bob's address was never involved
  const token = new URL(link).searchParams.get("token");
  const row = getDb()
    .select()
    .from(verification)
    .all()
    .find((r) => r.identifier === `reset-password:${token}`);
  expect(row?.value).toBe("ann");
});

test("asking again within two minutes is told so, with the time, instead of silently sending nothing", async () => {
  as("ann");
  const again = await account.emailPasswordLinkAction();
  expect(again.ok).toBe(false);
  expect(again.ok ? "" : again.error).toMatch(/already sent at \d\d:\d\d.*another at \d\d:\d\d/);
  expect(outbox.outbox.length).toBe(1);

  forgetGap(); // two minutes later
  expect((await account.emailPasswordLinkAction()).ok).toBe(true);
  expect(outbox.outbox.length).toBe(2);
  // and the earlier link was replaced, so only the newest works
  const live = getDb().select().from(verification).all();
  expect(live.filter((r) => r.identifier.startsWith("reset-password:") && r.value === "ann").length).toBe(1);
});

test("a mail that can't be sent says why, and doesn't hold them back", async () => {
  as("bob");
  mailState.mailer = {
    send: async () => {
      throw new MailError("Couldn't send the mail: connect ECONNREFUSED 127.0.0.1:1125");
    },
  };
  const failed = await account.emailPasswordLinkAction();
  expect(failed).toEqual({ ok: false, error: "Couldn't send the mail: connect ECONNREFUSED 127.0.0.1:1125" });

  mailState.mailer = outbox;
  const before = outbox.outbox.length;
  expect((await account.emailPasswordLinkAction()).ok).toBe(true); // at once, not after two minutes
  expect(outbox.outbox.length).toBe(before + 1);
  expect(outbox.outbox.at(-1)?.to).toBe("bob@x.io");
});

test("nobody signed in, and no mail on the server, are plain refusals", async () => {
  signedIn.session = null;
  expect(await account.emailPasswordLinkAction()).toEqual({ ok: false, error: "Please sign in." });
  as("ann");
  mailState.mailer = undefined;
  const off = await account.emailPasswordLinkAction();
  expect(off.ok ? "" : off.error).toContain("can't send mail");
  mailState.mailer = outbox;
});
