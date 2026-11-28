# Plan: phase 3, a team on one server

Status: **built** (steps 1 to 7). It builds on phases 1 and 2 (see [team-sync.md](team-sync.md)). Where it went differently: the organization plugin was not used (our own functions on its tables); a device pulls only its own user's entries, not everyone's on projects it leads (the team view is the dashboard's); the review's findings are in team-sync.md.

## Goal

Several people share one track server. Each has their own account, their own timers and entries, and sees the shared clients and projects they're allowed to. Roles decide who can create projects, assign people and see whose time.

Decided with you:

- **Roles:** owner, admin, project owner, member.
- **Who sees whose time:** a member sees only their own entries. A project owner also sees everyone's entries on projects they own. Admins and the owner see everything.
- **Time zones are not in this phase.** They become their own phase afterwards (a small zone helper, a per-user display zone, an org zone for reports).
- **No password reset for now.** A member who forgets their password is removed and re-invited.
- **One organization per server.** It is created together with the owner's account.
- Local mode and token mode keep working exactly as today (one user, everything allowed).

## What the exploration found (why the order matters)

1. **Core checks permissions but never uses who is acting.** `assertCan` runs, then nothing reads `actor.userId` or `actor.orgId`. No read function takes an actor. With a second user:
   - `runningEntry()`, `getEntry()`, `entriesBetween()`, `statusSnapshot()` return other people's data (and `startEntry` refuses B because A's timer runs).
   - `updateEntry`, `deleteEntry`, `restoreEntry`, `stopEntry`, `switchEntry` accept any entry id, so B can edit or stop A's.
   - `insertRow` stamps the user from one process-wide role, so B's writes would be stamped as the owner.
2. **Name and code checks are global,** not per organization (`listClients`, `findProjectByName`, `validateClientCode`). The INT counter (projects without a client) is global, and its unique index does not cover NULL clients.
3. **Sync pull scoping has no per-project rule yet, and one trap:** a user assigned to an existing project would never receive it, because their pull cursor is already past it. Removing a user from a project sends nothing, and the client keeps its local copies forever.
4. **`pushCatalog` has no permission check.** Any logged-in user can create or edit clients and projects (phase 1 allowed that on purpose).
5. **Removing a member does not end their sessions** in Better Auth, so their device would keep syncing.
6. **The dashboard shows every action to everyone** (no permission-based hiding), and `currentSession` makes every signed-in user an owner.

## The model

**Organization roles** (Better Auth's organization plugin, static roles; our own mapping from role to permissions in core, so core stays free of the auth library):

| Role | Can |
| --- | --- |
| owner | everything, including removing members and transferring ownership |
| admin | everything except owner-only actions: manage members, all clients and projects, see all entries |
| ~~project owner~~ (dropped, see `drop-project-owner.md`) | create projects **under clients they lead** (not just any client, see `permissions-rework.md`); on projects they lead (directly or through a led client): edit, assign people, see everyone's entries |
| member | track time on projects they're assigned to; see their own entries |

**Per-project role** (our own `project_members` table: project, user, `lead` or `member`). The person who creates a project becomes its lead automatically. Owners and admins don't need a row: they reach every project.

**Permissions:** the existing five plus `entry:read-all`, `project:assign`, `member:invite`, `member:manage`, `org:manage`. `can(actor, permission, { projectId })` gets the optional project argument that the code already reserves a comment for. Project-scoped permissions (`project:update`, `project:assign`, reading others' entries) are granted by being lead of that project or by an org-wide role.

## Steps, in order

Each step is a commit on the branch `feat/phase-3-teams`, gated on the full test suite, with the same habits as before (undo each fix to prove its test fails; independent review at the end).

### 1. Scoping in core (no schema change, the biggest security gain)

- Reads take the actor: `runningEntry`, `getEntry`, `entriesBetween`, `projectTotalMs`, `statusSnapshot`, `projectsByRecency`, `listProjects`, `listClients`, `getProject`, `findProjectByName`, `clientProjectCount`, `entryCount`. `LOCAL_ACTOR` (and a missing actor in non-strict mode) means "no scoping", so every local, CLI and token-mode behavior stays as it is.
- A non-local actor sees: its organization's rows; entries that are its own, plus, if it leads the project or has `entry:read-all`, the others' on those projects; only projects it is assigned to (or all, for owner and admin).
- Writes: stamp user and org **from the actor**, not from the process-wide role (`insertRow` takes the owner; the role fallback stays only for token mode). Ownership checks in `updateEntry`, `deleteEntry`, `restoreEntry`, `stopEntry`, `finishEntry`, `switchEntry`. `assertTrackable` checks assignment. `removeProject`, `mergeProjects` and `removeClient` stay admin-only and say plainly that they affect other people's entries.
- Uniqueness per organization: project names, client names and codes; INT numbering per organization.
- Tests: the permission matrix grows by role and by resource; new cross-user tests (B can't read, edit, stop or restore A's entry, B's timer is independent of A's, B can't track on an unassigned project); every existing local test still passes unchanged.

### 2. Schema, migration 0005

- Better Auth's organization tables (`organization`, `member`, `invitation`, and `active_organization_id` on `session`), generated with the same `auth generate` command and merged into our schema.
- `project_members` (server-side only, not synced).
- Index changes (CASE expressions, never commas, which drizzle-kit breaks): unique INT numbering per organization (`org`, `client` or none, `number`), and a partial unique `(org, code)` for clients. The existing indexes stay.
- Migration test (v5 to v6 keeps rows) and a dry run on a copy of your real server database before anything touches it.

### 3. Auth: organization, roles, invitations

- Add `organization()` with our roles (the plugin's own endpoints need its statements, so they are defined there too), `allowUserToCreateOrganization: false`, no `sendInvitationEmail` (invitations are links), expiry 7 days.
- `ensureOrganization()` at server start: creates the single organization and the owner's membership if missing, and moves rows that have no organization yet onto it (clients, projects, entries get the organization id, each renumbered so devices re-pull). This is also the upgrade path for your existing server database.
- **Invite-only sign-up** (the plugin has no official flow, so we build it): the sign-up request carries the invitation id in a header; the `before` hook accepts it only for a pending, unexpired invitation whose email matches, and the account is created as a member with the invited role. The first-owner path and its setup code stay as they are. The invitation id is the secret; the link is shown to the admin to copy.
- Removing a member deletes their member row **and all their sessions**.
- The bearer-token restriction stays: a device token can't call organization endpoints.
- Tests: invite gate (no invitation, wrong email, expired, used twice), role on accept, removal ends sessions, last owner can't be removed.

### 4. Server: members, scoped sync

- `sessionAuthenticator` looks up the member row on **every request** (so a removed member loses sync at once even without step 3's cleanup), and returns `orgId`, role and permissions. `SyncActor` gains permissions. `/me` returns role and permissions (additive).
- Pull: projects the actor may see, the clients of those projects, entries by the visibility rule above. `canSee` takes the visible project ids and `readAll`, so it stays a pure, tested function.
- **The cursor trap:** assigning someone to a project touches the project, its client and that person's entries on it (a no-op update that renumbers them), so their next pull delivers them.
- **Removal:** the server stops sending. The client keeps its local history, but can't track on a project it lost: `/me` includes the visible project ids, the CLI remembers them, and `start` refuses with a clear message. The server rejects such pushes anyway (`forbidden`).
- Push: `projectExists` becomes "assigned, and may track".
- **Catalog:** every row needs its permission (create project: `project:create`; edit: lead or `project:update`; clients: `client:manage`). Rejections are returned per row (additive field), so the client can report them instead of retrying forever.
- Tests: the in-memory simulation gains three users, assignment, removal and a stale device; the push and pull rules get role-by-role cases.

### 5. Dashboard

- `currentSession` resolves member, organization and role into an `Actor` with permissions. A signed-in user who is no longer a member counts as signed out.
- Every data function in `lib/data.ts` takes the actor. Start-timer and entry pickers list only assignable projects. Budgets and totals show team figures only to project owners and admins; a member sees their own time.
- New pages: **Members** (invite and copy the link, change role, remove), **Invitation** (`/invite/<id>`, sign-up with the invitation), and on a project: assign people and choose the lead.
- Permission-aware UI: edit, delete and assign menus are hidden when the actor can't use them (the server still enforces).
- Tests: the action tests get a second and third user (B can't edit A's entry, B's pickers list only assigned projects), plus the new pages' logic.

### 6. CLI

- Guard: while linked, creating or editing clients and projects locally is refused unless the cached permissions (from `/me`) allow it, so a member isn't left with rejected rows. This includes the automatic project creation in `track start` in a new git folder.
- The client database remembers which user and organization it is linked to (`meta`), and refuses to sync as someone else (today only the server is checked). `whoami` shows role.
- End-to-end test: a real server with an owner, a project owner and a member, each through the real CLI: project creation allowed or refused, assignment delivered and withdrawn, a removed member's device losing access.

### 7. Docs, review, rehearsal

- README, `AGENTS.md`, the team-sync plan.
- An independent read-only security review of the branch, as for phases 1 and 2.
- A rehearsal of the upgrade on a **copy** of your real server database (and a backup first) before the real one is migrated.

## Decisions I made that you can change

- **Project owners can't create clients,** only projects under existing clients (admins manage clients). Say if a project owner should be able to.
- **Entries are edited only by their owner.** Admins can read but not edit others' entries.
- **Members don't see budgets,** only their own time; project owners and admins see team totals.
- **Removed from a project:** the person keeps their own history locally but can't track on it.
- **The CLI can't manage projects for a member;** it points them to the dashboard.

## Risks and unknowns

- Better Auth's organization plugin on our synchronous SQLite driver is verified only by reading its source (it uses no transactions, so accept-invitation isn't atomic; we will do our own accept in one transaction). A short spike comes first, as in phase 2.
- Whether `allowUserToCreateOrganization: false` blocks the server-side creation; fallback is inserting the organization row ourselves.
- The upgrade of your existing server database (organization id on existing rows) is the riskiest data step; hence the copy and the rehearsal.
- Step 1 touches many call sites. The existing local tests are the safety net, since `LOCAL_ACTOR` must behave as before.

## Out of scope

Time zones (next phase), password reset, SMTP and email invitations, more than one organization per server, SSO and 2FA, hosting and Docker, CLI project management for members.
