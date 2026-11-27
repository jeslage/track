# Plan: email (invitations and password reset)

Status: **built** (steps 1 to 6). It builds on phase 3 (see [team-sync.md](team-sync.md), [phase-3-teams.md](phase-3-teams.md)). Where it differs from the draft: the per-address limit is a mark row written only for mails that go out; the reset endpoints allow 20 and 30 requests a minute (not 5 and 10); a reset also deletes approved device codes and the person's other links; there is a startup warning when no trusted address header is set. A reviewer's findings are below.

## Review (independent, read-only) found and fixed

- **Throttle poisoning:** every held-back request left a fresh token row that counted as "recent", so anyone could keep a person from ever getting a reset mail by asking more often than every two minutes. Now only a mail that really goes out writes the mark, and a held-back request deletes its own unused token.
- **Concurrent requests sent no mail** (each saw the other's row and skipped): the check and the mark are one transaction now. A failed send removes the mark, so they can ask again at once.
- **A login approved before the reset survived it:** an approved but uncollected `track login` turned into a fresh 180 day login after the reset. A reset now deletes that person's device codes.
- **Mailed links didn't invalidate each other:** using one link now deletes the person's other unused ones (the hand-made link already replaced earlier ones).
- **An address the mail library reads differently:** `victim(x)@x.com` was stored as invited but mailed to `victim@x.com`. Both the invitation and the mail layer refuse parentheses and backslashes now.
- **Shared rate-limit buckets without a trusted address header** (anyone can lock sign-in and reset for everyone): the reset limits are generous (the mail is held to one per person per two minutes and tokens can't be guessed), a reachable server without `TRACK_TRUSTED_IP_HEADER` warns at startup, and the README says so. The sign-in limit itself (5 a minute) is unchanged and still shared in that case.

Checked and fine: the mailed link is never built from request data, `redirectTo` is checked by Better Auth, token entropy, single use, removed members, device tokens can't ask for a reset, the 20 an hour invitation cap, header and HTML injection, SMTP credentials not in messages, the hand-made link command.

## Goal

Two things that today need a person to do it by hand:

1. **Invitations are sent by mail.** The owner or an admin enters an email and a role; the person gets a mail with the link. Today the inviter copies a link and sends it themselves.
2. **Password reset by mail.** A person who forgot their password asks for a link and sets a new one. Today they have to be removed and invited again.

Mail is optional. A server without mail settings behaves exactly as it does now (copy the link, remove and re-invite), so self-hosters who don't want SMTP lose nothing. Templates are written with react-email. For local development a Mailpit container catches every mail.

## What exists today (and what Better Auth gives us)

- Invitations: `createInvitation` in `packages/auth/src/org.ts` makes the link (`/invite/<id>`), the Members page shows it to copy. Nothing is sent.
- Better Auth 1.7.28 already has the reset flow, we only have to switch it on: `POST /request-password-reset { email, redirectTo }` calls our `emailAndPassword.sendResetPassword({ user, url, token })`; the mailed `url` is `/api/auth/reset-password/<token>?callbackURL=…`, which redirects to our page with `?token=`; `POST /reset-password { newPassword, token }` sets the password. Options: `resetPasswordTokenExpiresIn` (default 1 hour), `revokeSessionsOnPasswordReset`. It answers the same whether or not the email exists and equalizes timing, so it does not leak which addresses have accounts.
- `docker-compose.yml` is the (deferred) hosting file and refuses to start without `TRACK_SERVER_TOKEN`, so Mailpit goes in its own dev file.

## The design

### Sending

- A new package **`@track/mail`** (server only): reads its settings from the environment, wraps **nodemailer** (SMTP), renders react-email templates, sends. Three functions: `mailEnabled()`, `sendInvitationMail(...)`, `sendResetPasswordMail(...)`.
- Settings (all optional; mail is on when `TRACK_SMTP_URL` and `TRACK_MAIL_FROM` are set):

  | Variable | Example | Meaning |
  | --- | --- | --- |
  | `TRACK_SMTP_URL` | `smtp://localhost:1025`, `smtps://user:pass@smtp.example.com:465` | The SMTP server. `smtps://` is implicit TLS, `smtp://` uses STARTTLS when offered. |
  | `TRACK_MAIL_FROM` | `track <track@example.com>` | The sender address (your provider has to allow it). |

- Sending happens in the request that asked for it, with a 10 second timeout (there is no job queue and a small team doesn't need one). A failed send never loses the thing it belongs to: the invitation exists and its link is still shown, with "couldn't send the mail (reason), copy the link instead".
- **Tests and development without SMTP:** the transport is injectable. Tests use an in-memory outbox; with no settings nothing is sent and the UI says so.

### Templates (react-email)

- Live in `packages/mail/src/templates/`: `invitation.tsx`, `reset-password.tsx`, on a shared `layout.tsx` (wordmark, a card, a footer saying why you got it). Plain React components with inline styles (no Tailwind component: it is the usual source of rendering trouble in mail clients).
- Each is rendered twice, HTML and a plain-text alternative (`render(…, { plainText: true })`), so text-only clients and spam filters are happy.
- `bun run mail:preview` starts react-email's preview server (a dev-only dependency of this package) to see them in a browser. Every template has sample props in a `PreviewProps` export.
- Content: the **invitation** names who invited you, the role in words, the organization, the expiry date (7 days) and one button with the link; the **reset** says someone asked to reset the password, shows one button, the 1 hour expiry, and "if this wasn't you, ignore this mail: nothing changes".
- English only for now.

### Invitations by mail

- Creating an invitation on the Members page sends the mail when mail is on: "Invitation sent to ann@x.io". The copy link stays visible either way (a fallback, and useful when the address is wrong).
- "Waiting to join" gets a **Resend** button (sends the same link again; it doesn't change its expiry).
- The link is always built from `BETTER_AUTH_URL`, never from the request, so a forged `Host` header can't put an attacker's address into a mail.
- Only someone who may invite can trigger a mail, and an invitation already limits recipients to one open invitation per address, so this is not an open relay. A cap of 20 invitation mails an hour per inviter stops a compromised admin account from being used to spam.

### Password reset

- The login page gets **Forgot password?** (only when mail is on).
- **`/forgot-password`**: bare page like `/login`, one email field. It always answers "If there is an account for that address, we sent a link", whether or not there is one.
- The mailed link goes through Better Auth's own endpoint (it checks the token, then redirects to `/reset-password?token=…` on our site).
- **`/reset-password`**: bare page, new password and confirmation (8 to 128 characters, as at sign-up). It reads the token from the URL, then removes it from the address bar (`history.replaceState`) and sends `no-referrer`, so the token doesn't linger in history or leak through a Referer header. On success it says so and links to the login. It does not sign you in.
- The token works once and for 1 hour.
- **A reset ends every login of that person** (`revokeSessionsOnPasswordReset`): browsers and CLI devices. It is the safe default for "I forgot it" and the only sensible one for "someone else had it". The page says so, and each device then reports "login revoked" until `track login`.
- **Abuse limits:** a rate limit rule for `/request-password-reset` (the existing rate-limit machinery, shared across callers because no client address is believed without `TRACK_TRUSTED_IP_HEADER`), plus a per-address limit of one reset mail every 2 minutes, checked against the `verification` table in a `before` hook, so nobody can mail-bomb a person.
- Never logged: tokens and full links. Failures log the address's domain and the error only.
- The owner who loses the password **and** has no mail still needs a way back in: a small command on the server, `bun run server:reset-password <email>`, prints a one-time reset link for that account (no mail involved; it needs access to the server's database, which is the same trust as reading the secret).

### Development: Mailpit

- **`docker-compose.dev.yml`** with one service, `mailpit` (`axllent/mailpit`, tag pinned at build time): SMTP on `localhost:1025`, web UI on `http://localhost:8025`, no authentication, mails kept in memory only.
- `bun run dev:mail` starts it (`docker compose -f docker-compose.dev.yml up -d`), `bun run dev:mail:stop` stops it.
- `apps/dashboard/.env.local` (already the home of the login-mode settings) gets `TRACK_SMTP_URL=smtp://localhost:1025` and `TRACK_MAIL_FROM=track <track@localhost>`.
- The README gets a "Mail" section: the two variables, Mailpit for development, and a note that deliverability (SPF, DKIM, a sender your provider allows) is the SMTP provider's job. Passing the two variables through in the hosting compose file belongs to phase 4 (hosting), which is still deferred.

## Steps, in order

Each step is a commit on the branch `feat/email`, gated on lint, typecheck and the full test suite, with the same habits as before (undo each fix to prove its test fails; an independent security review at the end).

1. **`@track/mail`**: package, env config, nodemailer transport with an in-memory outbox for tests, the layout and two templates with preview props, plain-text output, `mail:preview`. Tests: rendering contains the link and the dates, escapes a name like `<b>Ann</b>`, strips line breaks from subjects, has a text alternative; a send failure becomes a readable error. **Spike first:** render a template inside the dashboard (a server action under `bun --bun next dev`, and in `next build`), because react-email renders through `react-dom/server`, which Next restricts in server components. If it complains, the package goes into `serverExternalPackages` in `next.config.ts`; the fallback is rendering in the `@track/auth` layer, away from React Server Components.
2. **Mailpit and config**: `docker-compose.dev.yml`, the two scripts, `.env.local` entries, README section, `AGENTS.md`. Checked by really sending a mail to Mailpit and reading it back through Mailpit's API.
3. **Invitations by mail**: the dashboard action sends after creating (and on "Resend"), the Members page shows "sent" or the fallback message, the 20 an hour cap. Tests with the outbox: the mail goes to the invited address with the right role, link and expiry; no mail without settings; a send failure keeps the invitation; the cap; a non-inviter can't trigger one.
4. **Password reset**: Better Auth settings (`sendResetPassword`, 1 hour, revoke sessions, rate limit rule, per-address limit hook), the pages `/forgot-password` and `/reset-password`, the login link, `proxy.ts` allowlist, form schemas. Tests through real Better Auth requests and the outbox: the generic answer for known and unknown addresses (and no mail for an unknown one), the link works once, an expired token fails, a wrong or reused token fails, the new password signs in and the old one doesn't, every session and device token of that person is gone, the per-address limit, a removed member can't reset.
5. **Owner recovery command** (`server:reset-password`): prints a link; same tests as above for the token it makes.
6. **Docs, review, real run**: README and `AGENTS.md`; an independent read-only security review (token handling, enumeration, header and link injection, mail-bombing, referrer leaks, redirect targets); a real click-through in the dashboard against Mailpit (invite someone, open the mail, join; forgot password, reset, sign in; see the CLI device report "revoked").

## Decisions I made that you can change

- **SMTP only** (nodemailer), no provider SDKs (Resend, Postmark, …). Every provider offers SMTP, so one transport covers them; a provider API can be added behind the same functions later.
- **Mail is optional**, the copy-the-link flow stays as the fallback and for servers without SMTP.
- **A reset logs out every device** of that person.
- **Reset links last 1 hour, invitations 7 days** (unchanged).
- **Sending is synchronous** in the request (10 second timeout), no queue.
- **English only**, no per-user language.
- **A separate `docker-compose.dev.yml`** for Mailpit rather than a profile in the hosting file.

## Risks and unknowns

- react-email's renderer inside Next (see the spike in step 1). The package is small, so the fallback costs little.
- Mail clients render HTML differently; the layout is a plain table-based card with inline styles on purpose, and Mailpit's HTML check helps, but nothing replaces looking at it in a real inbox once.
- Deliverability of invitations from a self-hosted server is the operator's SMTP setup, not something this code can fix; the copy-link fallback stays visible for exactly that reason.
- Reset needs the server to be reachable at `BETTER_AUTH_URL`: the link in the mail uses it, so a wrong value there breaks the links (the same setting already controls cookies and device login).

## Out of scope

Email verification at sign-up (the invitation already proves the address), notification mails (a timer left running, weekly summaries), changing your email address, mail templates per language, provider-specific APIs, SMTP for the hosting compose file (phase 4), "change password" while signed in (a small account page that can follow).
