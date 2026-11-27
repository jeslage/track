# Plan: settings (account, password, devices)

Status: **built** (steps 0 to 6) on `feat/settings`.

## Changed afterwards: the password goes through the mailed link only

The in-Settings change-password form (current password, new password, a "sign out everywhere else" switch) and its "your password was changed" notice mail were **removed**, on the owner's rule that a hijacked account must not be able to change its password from the UI. Now `/change-password` is refused for every caller; the Password card has one button, **Email me a link**, which sends the existing reset mail (one use, one hour, ends every login of that person) and the new password is chosen on `/reset-password`. Without mail the card says so (the operator's `bun run server:reset-password` is the way). The cards (Profile, Password, Account; Devices) separate the settings. The button calls its own action instead of the public reset request, because that one has to answer the same for every address and sends in the background: it said "a link is on its way" even when the mail was held back (one per two minutes) or failed. The action awaits the send and reports sent, held back (with the time) or the mail error. The sections below describe the first version; the form, the rate-limit rule for `/change-password` and the notice mail no longer exist.

## What the build and the review changed

- A real run caught a bug the tests missed (they stub the mail function): the notice's date used an invalid `Intl` option and threw inside the hook, so a successful password change answered 500 and logged this browser out. The date is now built by a tested `formatMailDate` in `@track/mail`, and the hook is wrapped so any failure in the mail function (even a synchronous throw) is only logged.
- Review (independent, read-only) found and fixed: an approved-but-uncollected `track login` survived "sign out everywhere else" and "Log out all other devices" (Better Auth deletes sessions only), so those paths now delete the person's pending device codes in the `after` hook; names accepted control and zero-width characters and untrimmed spaces on direct API calls (now refused, emoji and non-Latin names fine); mail-failure log lines could carry the recipient's address (redacted); the hook's "no mail for a failed change" is pinned for 401 and 400 as well.
- Left as is: a completed *reset* sends no notice mail (the person has the mailbox); the count in the "log out" toast is computed before the revoke (cosmetic under races).

## Context

Today a signed-in person has exactly one settings screen, **Devices** (`/settings/devices`, linked from the sidebar footer). They cannot change their display name, cannot change their password while signed in (the reset flow only helps when it is forgotten), and have no single place to look at "my account". The name matters more now: it is shown in the Members page, the Person column, the Team tab and in the sender line of invitation mails. This plan adds a small **Settings** area for the signed-in person (accounts mode only) with an Account page, the existing Devices page moved under it, and a few safe account actions. It is written so the planned time-zone work can add a Preferences page later without restructuring.

Decisions already made / assumed (change them if you disagree):
- **Accounts mode only.** Without accounts (local mode) there is no person to configure; the Settings link isn't shown. The shell is built so a later "Preferences" page (time zone, shown in local mode too) can be added.
- **Not now:** changing the email address (needs a verification mail to the new address and a way to handle a typo locking you out), deleting your own account (people are removed by the owner; the owner can't be removed), profile pictures, 2FA.
- Mail stays optional: the "your password was changed" notice is sent only when mail is on.

## Design

**Structure** (all inside `app/(app)`, so the shell and `requireSession()` apply):
- `/settings` redirects to `/settings/account`.
- `app/(app)/settings/layout.tsx`: page header "Settings" plus a small sub-navigation (Account, Devices), using the existing `RouteTabs` pattern or plain links; each page keeps its own URL so `/settings/devices` still works.
- Sidebar footer (`components/app-sidebar.tsx`): the "Devices" link becomes **Settings** (gear icon, active on `/settings/*`); the email line and Sign out stay.

**Account page** (`/settings/account`, `app/(app)/settings/account/page.tsx`):
- *Profile*: display name (editable, 1 to 100 characters, trimmed). Email, role and organization shown read-only. Saving calls Better Auth's `POST /update-user { name }` from the browser through `lib/auth-client.ts` (same pattern as sign-in), then `router.refresh()` so the sidebar and Members page show it.
- *Password*: current password, new password, repeat (8 to 128 characters, same as sign-up and reset), and a checkbox **"Sign me out everywhere else"** (default on; it ends the other browsers and every `track login` device, and the text says so). Calls `POST /change-password { currentPassword, newPassword, revokeOtherSessions }`. The current session stays signed in. A wrong current password gives a plain field error.
- No danger zone.

**Devices page** (`/settings/devices`, existing): keep as is, add **Log out all other devices** (Better Auth `POST /revoke-other-sessions`, cookie only; a confirm dialog because it ends terminal logins), and a one-line pointer to Account for the password.

**Security points**
- All Better Auth calls from the dashboard keep using the cookie only (`cookieOnlyHeaders`), already enforced by the source-scan test; the browser forms call `/api/auth/*` with the cookie like the sign-in form does, and a device bearer token is refused by the `BEARER_PATHS` hook for `/change-password` and `/update-user` (assert in a test).
- Add rate-limit rules for `/change-password` (5 a minute) in `createAuth` (`packages/auth/src/auth.ts`, `customRules`), so a hijacked browser session can't be used to guess the current password online without limit. Note the existing caveat: without `TRACK_TRUSTED_IP_HEADER` the bucket is shared.
- **Notice mail** when a password is changed: a third react-email template `password-changed.tsx` in `packages/mail/src/templates/` ("Your track password was changed. If this wasn't you, reset it now: <link to /forgot-password>, and ask the owner to check Devices"). Sent from an `after` hook for `/change-password` in `createAuth` through a new optional `AuthOptions.onPasswordChanged({ to, name })`, wired in `apps/dashboard/lib/auth-mode.ts` like `sendResetPassword` (only when `mailEnabled()`, sent in the background, failures logged without the address). The link is built from `BETTER_AUTH_URL`.
- The name is also used in invitation mails; `oneLine`/HTML escaping already cover odd characters, and the form trims and limits length.

## Steps (each a commit on branch `feat/settings`, gated on lint, typecheck, tests; deliberate-breakage checks for each guard)

0. Save this plan as `docs/plans/settings.md` (same habit as earlier plans) and commit it.
1. **Settings shell**: `/settings` redirect, settings layout with the sub-navigation, sidebar Settings link; move nothing's URL. Test: `parseSettingsTab`-style logic if any; smoke over HTTP that `/settings`, `/settings/account`, `/settings/devices` answer for a signed-in person and redirect to the login otherwise.
2. **Account: name**: schema `profileForm` in `apps/dashboard/lib/schemas.ts`, `components/profile-form.tsx`, `auth-client` helper `updateName`, page shows email, role (`ROLE_LABELS`), organization (`organizationName()` from `@track/auth`). Tests: schema (trim, 1 to 100); a real Better Auth request (packages/auth test) that `/update-user` changes the name and cannot change the email or role; the Members page view (`getMembersView`) shows the new name.
3. **Account: change password**: `changePasswordForm` schema (current, new, repeat equal, 8 to 128), `components/change-password-form.tsx`, `auth-client` helper `changePassword`, rate-limit rule. Tests against real Better Auth (packages/auth): wrong current password is refused and nothing changes; success changes it (old fails, new works); with "everywhere else" the other session and a bearer device token are gone and the current session survives; without it they survive; a bearer token can't call it; the 6th attempt in a minute gets 429.
4. **Password-changed notice**: template (preview props, HTML and text, in `packages/mail`), `onPasswordChanged` option and `after` hook, dashboard wiring. Tests with the outbox: mail goes to the account's address with the right link after a change; none for a failed change; none when mail is off; a send failure doesn't fail the change.
5. **Devices: log out all other devices**: button with confirm dialog, action calling `/revoke-other-sessions` with cookie-only headers (add to the existing `lib/actions/devices.ts`, which already uses `cookieOnlyHeaders`). Test: real Better Auth, others gone, current kept; the source-scan test still passes.
6. **Docs, review, run**: README (a "Your account" paragraph: name, password, devices, what "sign out everywhere" does to `track login`), `AGENTS.md` (settings structure and the rules above), mark this plan built. A small independent read-only review of the password-change and notice-mail path (token/credential handling, rate limit, what the `after` hook can leak, bearer restrictions), then a real run: dashboard copy + Mailpit, change the password with and without "sign out everywhere", read the notice mail, check `track whoami` after.

## Critical files

- `apps/dashboard/components/app-sidebar.tsx` (Settings link), `apps/dashboard/app/(app)/settings/{layout,page}.tsx` (new), `.../settings/account/page.tsx` (new), `.../settings/devices/page.tsx` (existing)
- `apps/dashboard/components/{profile-form,change-password-form}.tsx` (new, modeled on `login-form.tsx` / `reset-password-form.tsx`: react-hook-form `Controller` + `Field`, zod via `zodResolver`)
- `apps/dashboard/lib/{schemas,auth-client,auth-mode}.ts`, `lib/actions/devices.ts`
- `packages/auth/src/auth.ts` (`customRules`, `after` hook, `onPasswordChanged`), `packages/auth/src/org.ts` (`organizationName`, `memberName` already exist)
- `packages/mail/src/{index.ts,templates/password-changed.tsx}`

Reuse: `cookieOnlyHeaders` (`packages/auth/src/headers.ts`), `requireSession()` (`lib/session.ts`), `ROLE_LABELS` (`@track/core/pure`), `RouteTabs`, the form/field components, `memoryMailer()` and the Better Auth request helpers from `packages/auth/test/reset.test.ts`, the dashboard-copy smoke pattern used for earlier steps.

## Verification

- `bun run lint && bun run typecheck && bun run test` green after every step.
- Real Better Auth tests as listed per step (they use real endpoints, a temp database and the in-memory mailer).
- Smoke over HTTP against a dashboard copy in accounts mode (temp database, never the real one): owner signs up, the three settings pages answer, name change shows on the Members page, password change works and the old password stops, "everywhere else" ends a second session.
- With `bun run dev:mail` running: the notice mail appears in Mailpit (http://localhost:8125) with the right link; then stop it.
- Manual (you): click through Settings in your browser, change your name, change the password with the checkbox on, and run `track whoami` to see the device report "login revoked".

## Out of scope

Changing the email address, deleting the account, avatars, 2FA, time-zone and other preferences (the planned time-zone work adds a Preferences page to this shell), per-device renaming, notification settings.
