import { expect, test } from "bun:test";
import {
  defaultMailer,
  mailConfigFromEnv,
  mailEnabled,
  memoryMailer,
  oneLine,
  renderMail,
  sendInvitationMail,
  sendResetPasswordMail,
  smtpMailer,
} from "../src";
import InvitationMail from "../src/templates/invitation";
import ResetPasswordMail from "../src/templates/reset-password";

const link = "https://track.example.com/invite/abc_DEF-123";
const invitation = {
  to: "ann@example.com",
  inviterName: "Johannes",
  organization: "track",
  role: "project owner",
  link,
  expiresOn: "4 December 2026",
};

test("the settings: both or neither, and a typo is an error, not silence", () => {
  expect(mailConfigFromEnv({})).toBeUndefined();
  expect(mailEnabled({})).toBe(false);
  expect(mailConfigFromEnv({ TRACK_SMTP_URL: "smtp://localhost:1025", TRACK_MAIL_FROM: "track <t@x.io>" })).toEqual({
    url: "smtp://localhost:1025",
    from: "track <t@x.io>",
  });
  expect(mailConfigFromEnv({ TRACK_SMTP_URL: "smtps://u:p@h.io:465", TRACK_MAIL_FROM: "t@x.io" })?.from).toBe("t@x.io");
  expect(() => mailConfigFromEnv({ TRACK_SMTP_URL: "smtp://localhost:1025" })).toThrow(/both/);
  expect(() => mailConfigFromEnv({ TRACK_MAIL_FROM: "t@x.io" })).toThrow(/both/);
  expect(() => mailConfigFromEnv({ TRACK_SMTP_URL: "localhost", TRACK_MAIL_FROM: "t@x.io" })).toThrow(/address/);
  expect(() => mailConfigFromEnv({ TRACK_SMTP_URL: "http://localhost", TRACK_MAIL_FROM: "t@x.io" })).toThrow(
    /smtp:\/\//,
  );
  expect(() => mailConfigFromEnv({ TRACK_SMTP_URL: "smtp://h:25", TRACK_MAIL_FROM: "not an address" })).toThrow(
    /address/,
  );
  expect(() => mailConfigFromEnv({ TRACK_SMTP_URL: "smtp://h:25", TRACK_MAIL_FROM: "a@b.io\nBcc: x@y.io" })).toThrow(
    /address/,
  );
  expect(defaultMailer({})).toBeUndefined();
});

test("an invitation mail has the link, who invited, the role and the expiry, as HTML and as text", async () => {
  const { html, text } = await renderMail(InvitationMail(invitation));
  for (const body of [html, text]) {
    expect(body).toContain("Johannes");
    expect(body).toContain("project owner");
    expect(body).toContain("4 December 2026");
    expect(body).toContain(link);
  }
  expect(html).toContain("<html");
  expect(text).not.toContain("<");
});

test("a name can't put markup in a mail", async () => {
  const { html } = await renderMail(InvitationMail({ ...invitation, inviterName: '<img src=x onerror="alert(1)">' }));
  expect(html).not.toContain("<img src=x");
  expect(html).toContain("&lt;img");
});

test("the reset mail has the link and says what resetting does", async () => {
  const reset =
    "https://track.example.com/api/auth/reset-password/tok?callbackURL=https%3A%2F%2Ftrack.example.com%2Freset-password";
  const { html, text } = await renderMail(ResetPasswordMail({ name: "Ann", link: reset, validFor: "1 hour" }));
  expect(text).toContain("tok?callbackURL");
  expect(html).toContain("1 hour");
  expect(text).toContain("logs you out everywhere");
  expect(text).toContain("didn't ask for this");
});

test("sending goes through the mailer with the right subject and both bodies", async () => {
  const mailer = memoryMailer("track <t@x.io>");
  await sendInvitationMail(invitation, mailer);
  await sendResetPasswordMail({ to: "ann@example.com", name: "Ann", link, validFor: "1 hour" }, mailer);
  expect(mailer.outbox.map((m) => [m.to, m.subject, m.from])).toEqual([
    ["ann@example.com", "Johannes invited you to track on track", "track <t@x.io>"],
    ["ann@example.com", "Reset your track password", "track <t@x.io>"],
  ]);
  expect(mailer.outbox[0]?.html).toContain(link);
  expect(mailer.outbox[0]?.text).toContain(link);
});

test("a subject stays one line, and a bad address is refused", async () => {
  expect(oneLine("Hi\r\nBcc: attacker@x.io")).toBe("Hi Bcc: attacker@x.io");
  const mailer = memoryMailer();
  await sendInvitationMail({ ...invitation, inviterName: "Evil\r\nBcc: attacker@x.io" }, mailer);
  expect(mailer.outbox[0]?.subject).not.toMatch(/[\r\n]/);
  for (const to of [
    "not an address",
    "a@b",
    "a@b.io,c@d.io",
    "Ann <a@b.io>",
    "a@b.io\nBcc: c@d.io",
    "victim(x)@x.com", // a mail library reads this as a comment and delivers to victim@x.com
    "a@b\\.io",
  ])
    await expect(sendInvitationMail({ ...invitation, to }, mailer)).rejects.toThrow(/isn't an email address/);
  expect(mailer.outbox.length).toBe(1);
});

test("without settings there is a clear error, and an SMTP failure says why without the password", async () => {
  await expect(sendInvitationMail(invitation, undefined)).rejects.toThrow(/Mail isn't set up/);
  // nothing listens on port 1: a refused connection
  const mailer = smtpMailer({ url: "smtp://user:secret-pw@127.0.0.1:1", from: "t@x.io" });
  const failure = await mailer.send({ to: "a@b.io", subject: "s", html: "<p>h</p>", text: "t" }).catch((e) => e);
  expect(failure).toBeInstanceOf(Error);
  expect(failure.message).toMatch(/Couldn't send the mail/);
  expect(failure.message).not.toContain("secret-pw");
});

// Against a real SMTP server: `bun run dev:mail`, then
//   MAILPIT_SMTP=smtp://localhost:1125 MAILPIT_API=http://localhost:8125 bun test packages/mail
test.skipIf(!process.env.MAILPIT_SMTP || !process.env.MAILPIT_API)(
  "a mail really arrives in Mailpit, whole",
  async () => {
    const api = process.env.MAILPIT_API as string;
    const to = `ann-${Date.now()}@example.com`;
    await sendInvitationMail(
      { ...invitation, to },
      smtpMailer({ url: process.env.MAILPIT_SMTP as string, from: "track <track@localhost>" }),
    );
    const list = (await (await fetch(`${api}/api/v1/search?query=${encodeURIComponent(`to:${to}`)}`)).json()) as {
      messages: { ID: string; Subject: string }[];
    };
    expect(list.messages.length).toBe(1);
    const message = (await (await fetch(`${api}/api/v1/message/${list.messages[0]?.ID}`)).json()) as {
      HTML: string;
      Text: string;
      From: { Address: string };
    };
    expect(message.From.Address).toBe("track@localhost");
    expect(message.HTML).toContain(link);
    expect(message.Text).toContain(link);
  },
);

// Against a real SMTP server: `bun run dev:mail`, then
//   MAILPIT_SMTP=smtp://localhost:1125 MAILPIT_API=http://localhost:8125 bun test packages/mail
test.skipIf(!process.env.MAILPIT_SMTP || !process.env.MAILPIT_API)(
  "a mail really arrives in Mailpit, whole",
  async () => {
    const api = process.env.MAILPIT_API as string;
    const to = `ann-${Date.now()}@example.com`;
    await sendInvitationMail(
      { ...invitation, to },
      smtpMailer({ url: process.env.MAILPIT_SMTP as string, from: "track <track@localhost>" }),
    );
    const list = (await (await fetch(`${api}/api/v1/search?query=${encodeURIComponent(`to:${to}`)}`)).json()) as {
      messages: { ID: string; Subject: string }[];
    };
    expect(list.messages.length).toBe(1);
    const message = (await (await fetch(`${api}/api/v1/message/${list.messages[0]?.ID}`)).json()) as {
      HTML: string;
      Text: string;
      From: { Address: string };
    };
    expect(message.From.Address).toBe("track@localhost");
    expect(message.HTML).toContain(link);
    expect(message.Text).toContain(link);
  },
);
