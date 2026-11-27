# Permissions rework: people are assigned to clients (and optionally to single projects)

**Status: built** on `feat/client-members`. Differences from the plan: the Members page does not list a person's
assignments side by side (the Team cards on the client and project pages are the way to see and change them); a lead
of a client adds only members, never leads, which is enforced for clients, while project assignment keeps its earlier
behaviour (a project lead may still make another lead). The open questions were answered as suggested.

## The bug

A person invited as **project owner** and assigned as plain **member** on one project each of two clients can create
new projects under both clients.

Cause: `project:create` is an organization-wide permission (`roles.ts`: `project_owner: ["entry:track", "project:create"]`).
`createProject` only asks `assertCan(actor, "project:create")` and then `assertClientExists`, which checks the
organization, not whether *this person* has anything to do with that client. A client is visible to anyone assigned to
any of its projects (`seesClient` / `visibleClients`), so being a mere member of one project is enough to pick the
client in the form. The same hole exists elsewhere:

1. `updateProject({ clientId })`: moving a project under another client is only checked with `project:update` on the
   project, never against the target client.
2. `sync-server.ts` `pushCatalog`: a catalog `create` row needs only `can(who, "project:create")`.
3. `createProject` without a client (`INT-n` projects): any project owner may add internal projects.
4. The dashboard (`lib/data.ts` `canCreateProject`) is one global boolean, so the button shows for every client.

Underlying problem: the model has no way to say "this person works for this client". Access is only per project, and
the client is a side effect of it.

## The model

Two kinds of assignment, both with a role of `member` or `lead`:

| Assignment | Table | Grants |
| --- | --- | --- |
| **Client** (new) | `client_members` (client, user, role) | member: see the client and **all its projects, including future ones**, track time on them. lead: additionally create projects under the client, and on every project of it: edit, assign people, see everyone's entries |
| **Project** (exists) | `project_members` (project, user, role) | unchanged: that one project (and its client, for display). For a person who should not see the rest of a client |

A person's reach is the **union**: projects of their clients, plus projects they are assigned to directly. Leading
either way grants the lead rights on what it covers (a client lead leads every project of the client).

Organization roles stay as the ceiling for what kind of thing a person may do:

- owner, admin: unchanged, reach everything, org-wide `project:create`, `client:manage`.
- **project owner**: loses org-wide `project:create`. Gets `project:create-in-client`, usable only for clients they
  **lead**. They can't create clients (`client:manage` stays admin-only) or clientless (`INT-n`) projects.
- member: tracks time where assigned; may be made lead of a client or project only if their role allows leading
  (see the question below).

Whoever creates a project still becomes its lead (unchanged). Setting someone up is now one step: an admin makes them
lead of the client; no placeholder project needed.

## Steps

Each step is a commit on a branch `feat/client-members`, gated on the full test suite.

### 1. Schema and core, no behaviour change yet

- `packages/db/src/schema.ts`: `client_members` (`client_id`, `user_id`, `role` `lead|member`, composite key, cascade
  like `project_members`). `bun run db:generate`, commit `drizzle/` and the generated file. Server-side only, like
  `project_members` (not a synced row; it is resolved into the actor and the pull scope).
- `Actor` (`actor.ts`) gains `assignedClients` and `ledClients` (sets of client ids; empty for owner, admin, local).
  `assigned` and `led` (project ids) keep their meaning. Actor builders (`actorFor`, `coreActorOf`, `ownerActor`,
  `LOCAL_ACTOR`) fill the new fields; resolution adds one query on `client_members`.

### 2. Scope: what a person can see

- `visibleProjectIds` / `projectScope` (`scope.ts`): a project is visible when its id is in `assigned ∪ led`, **or** its
  `client_id` is in `assignedClients ∪ ledClients`. The scope becomes a SQL `or` on the project's client column, so it
  is a query, never a precomputed id list (new projects under a client appear on their own).
- `entryScope`: own entries on visible projects; everyone's on projects of a **led client** as well as on led projects.
- `can(actor, permission, { projectId, clientId })`: the lead grants (`project:update`, `project:assign`,
  `entry:read-all`) apply when the project is led **or** its client is led; the project's client is looked up once and
  passed in by the caller (`resource.clientId`), never queried inside `can`.
- New `canCreateProject(actor, clientId)`: org-wide `project:create`, or `project:create-in-client` with `clientId` in
  `ledClients`. Add the permission to `PERMISSIONS`; `project_owner` swaps `project:create` for it.
- Visible clients: a client is visible when it is in `assignedClients ∪ ledClients`, or has a visible project
  (`seesClient`, `visibleClients` in `sync-server.ts`).

### 3. Mutations: close the holes

- `createProject`: check `canCreateProject(who, input.clientId)`; clientless needs org-wide `project:create`. One
  message for "no right" and "can't see that client": "You can only create projects for clients you lead."
- `updateProject`: a change of `clientId` also needs `canCreateProject(who, <target client>)`. Moving out needs nothing
  extra (it was already `project:update`).
- `pushCatalog`: catalog `create` rows use `canCreateProject` with the row's resolved client; an edit that moves a
  project into another client needs it too. Rejections stay `forbidden`.
- New `assignClient(clientId, userId, role, actor)` / `unassignClient`: permission `project:assign` for that client
  (lead of it, or org-wide). `removeMember` also deletes the person's client assignments, like their project ones.
  Each takes the actor and passes it on (action tests run with `requireExplicitActors()`).
- **Cursor trap** (sync pull cursors are already past old rows): `assignClient` and a promotion to client lead call
  `redeliver` for the client, **all its projects** and the person's entries on them. A new project under a client needs
  nothing (it gets a fresh sequence number). Unassigning just stops sending, as for projects.
- Moving a project to another client, or merging projects, already `redeliver`s; people who see the project only via
  its old client stop seeing it, via the new one start, which the existing redelivery covers.

### 4. Sync pull and `/me`

- Pull sends the projects the person reaches (by either assignment), the clients of those, and only their **own**
  entries on them (unchanged rule). Scope is resolved from the member on every request, so the resolver reads
  `client_members` too.
- `/me` gains additive fields: `clients` (ids; null = all) and `ledClients`. `projects` keeps meaning "every project the
  person reaches", now including those via a client, so older CLIs keep working. `@track/sync` protocol type test: update
  the shapes.
- CLI: `linkActor` fills the new actor sets from `sync.scope`; `project add -c <client>` is refused with the readable
  `TrackError`; the client picker lists only clients the person may create under. `assertTrackable` already refuses a
  project the device was taken off; it follows the new visibility.

### 5. Dashboard

- `ClientNode` gets `canEdit`, `canAssign`, `canCreateProject`; `getCapabilities` keeps the org-wide boolean only for
  clientless projects and the global button.
- New **Team** card on the client page (`components/client-team.tsx`, actions in `lib/actions/clients.ts`), same
  pattern as the project card (`project-team.tsx`): add a person as member or lead, change role, remove. A project's
  Team card additionally shows people who reach it through the client, read-only, labelled "via client".
- The project dialog's client select lists only clients the person may create under; "no client" only with the
  org-wide right. The server enforces regardless (action → core).
- Members page: a person's detail shows their client and project assignments side by side.

### 6. Docs

`phase-3-teams.md` (role table and model), `AGENTS.md` (the "Scoping" and "Scoped sync" paragraphs: client membership,
union scope, `ledClients`, the redeliver rule), and this file marked as built.

## Tests (each proven to fail without its fix)

- Permission matrix (`actor.test.ts`): project owner × {lead of client, member of client, member of one project only,
  unrelated}; owner and admin unchanged; clientless allowed only org-wide.
- **Regression for the reported case:** project owner, member on one project of each of A and B → `createProject` for
  A and B throws; made lead of client A → A works, B still throws.
- Visibility: a client member sees a project created after they were assigned; a project-only member does not see the
  client's other projects; a client lead reads everyone's entries on all its projects, a client member does not.
- `updateProject` into a client you don't lead throws; into one you lead works.
- `pushCatalog` create/move under a non-led client → `forbidden`; under a led client → accepted.
- Sync: assigning a client redelivers old projects (the cursor-trap test, modelled on the existing project one);
  unassigning stops sending but keeps history; `removeMember` clears client assignments.
- Dashboard: capabilities per role, the client Team card actions refuse without `project:assign`, a forged `clientId`
  in a create action is refused. `team.test.ts` (real CLI): the member-only project owner is refused through
  `track project add`, a client lead succeeds.

## Open questions

1. May a plain **member** (org role) be made *lead* of a client or project? Today the creator becomes lead whatever
   their role, but `project:create` gates that. Suggestion: yes, a lead is a per-resource role independent of the org
   role, and `project:assign` for a lead covers only assigning members, never promoting someone above their org role.
2. Existing project owners who lead nothing lose project creation until an admin makes them lead of a client. No data
   migration; only the rule changes. Acceptable?
3. A person assigned both to a client and to one of its projects: the project row is redundant but harmless; the client
   Team card should not offer to add them to that project again.
