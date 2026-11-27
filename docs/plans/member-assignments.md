# Assigning a person to clients and projects from one page

**Status: built** on `feat/member-assignments`, with the defaults of the open questions (Save-all, no project row under a covered client, no limited page for client leads).

## Problem

Putting a person on several clients or projects means opening each client or project page, going to its Team tab and
adding them there. An owner onboarding someone clicks through N pages. The assignment should also be doable from the
person's side.

## Design: a page per member, `/members/[userId]`

The Members list links each row to a page for that person (name, email, org role, a link back). The page has one
**Access** card: every client the viewer may assign on, each with its projects nested, and a role select per row.

```
Ann (member)                                          [Discard] [Save 3 changes]
Search clients and projects…

 Acme (AC)                              [ Member  v ]   works for all 4 projects
   AC-1 Website                         via client
   AC-2 App                             via client
 Beta (BE)                              [ none    v ]
   BE-1 Shop                            [ Lead    v ]
   BE-2 Blog                            [ none    v ]
 Gamma (GA)                             [ Lead    v ]   can create projects
```

- Client select: none / Member / Lead. Project select: none / Member / Lead.
- A project under a client the person already works for shows "via client" (read-only), the same rule as the Team
  card: no duplicate rows. Setting the client to none makes its project selects editable again.
- Changes are collected locally and saved with one button, with a count and Discard. One save, one toast, no clicking
  through spinners. Search filters clients and projects; clients with a change stay visible while filtering.
- Hints that explain, not block: lead on a client says "can create projects" only when the person's org role is
  project owner (`project:create-in-client`); for a plain member it says "edits and sees everyone's time on its
  projects".
- Owners and admins are not assignable (they reach everything): their page says so instead of showing the card.
- Access: the Members page is for `member:invite` (owner, admin), so only they see the member page and the full tree.
  The existing Team cards stay for a client lead working on their own client. Making leads stays an owner/admin act, so
  the page needs the organization-wide `project:assign`.

A follow-up, not in this plan: from the list, select several people and add them to one client, for the reverse
direction ("everyone in the design team on Acme").

## Core: one atomic change

New in `packages/core/src/assignments.ts`:

- `assignmentsOf(userId, actor)`: `{ clients: { clientId, role }[], projects: { projectId, role }[] }`, the direct rows
  only (the page derives "via client" itself).
- `setAssignments(userId, change, actor)`, where `change` is
  `{ clients: Record<clientId, "lead" | "member" | null>, projects: Record<projectId, ... | null> }` holding only what
  changed. It checks `project:assign` (organization-wide: this is the owner's tool, not the lead's), that the target is
  a member and not owner or admin, that every client and project exists and is visible, then applies all rows in one
  transaction and calls `redeliver` once per newly added client or project (the sync cursor trap: a device must be
  sent rows its cursor is already past). Removal rows are deleted; entries stay as with `unassign*`.
- The existing `assignClient`/`assignProject`/`unassign*` stay for the Team cards; `setAssignments` reuses their row
  logic through small shared helpers rather than duplicating it, so there is one place for "what does adding a row do".
- `canMakeLeads` rule is trivially satisfied (org-wide `project:assign`), but `setAssignments` still goes through
  `assertCan(actor, "project:assign")` without a resource so a lead can never reach it.
- Needs a row in the permission matrix (`actor.test.ts`).

## Dashboard

- `lib/members.ts`: `getMemberAccessView(actor, userId)`: the member, plus the clients tree (id, name, code, color,
  projects with key and name) and the person's direct client and project roles. Undefined for non-assigners and for
  owners/admins as a target (page shows the note). Built on `getClientTree(actor)` so visibility stays core's job.
- `lib/schemas.ts`: `assignmentsInput` (zod): `userId`, `clients` and `projects` as records of role-or-null, bounded
  size. The action re-parses it like every action.
- `lib/actions/members.ts`: `setAssignmentsAction` through `runAction`, passing the actor on; returns a message like
  "Ann: 2 clients, 1 project added, 1 removed".
- `app/(app)/members/[userId]/page.tsx`: server page, `requireSession`, `notFound` for non-assigners or unknown ids;
  `components/member-access.tsx`: client component with the tree, local diff state, Save and Discard
  (`react-hook-form` is not needed: the state is a map of changes). Roles are selects with the `items` prop.
- Members list (`members-panel.tsx`): the name becomes a link to the member page, plus a short summary column
  ("3 clients, 2 projects", from `assignmentsOf`).
- `proxy.ts` needs no change (the page is inside `(app)`).

## Steps

Branch `feat/member-assignments`, each step gated on the full test suite.

1. **Core**: `assignmentsOf`, `setAssignments`, shared helpers, matrix row, tests (below).
2. **Server side of the dashboard**: schema, `getMemberAccessView`, `setAssignmentsAction`, tests.
3. **Page and component**: member page, `MemberAccess` with diff, search and via-client rows; list links and summary.
4. **Docs**: `AGENTS.md` paragraph, this file marked built.

## Tests (each proven to fail without its fix)

- `setAssignments` applies a mixed change (add, change role, remove, across clients and projects) in one transaction;
  a bad row (unknown project, owner as target) changes nothing at all.
- A device that was past the rows receives the added clients and projects (cursor trap, as in `client-members.test`).
- A client lead (no org-wide `project:assign`) and a member are refused; admin and owner work.
- Removing leaves entries and the other assignment kind untouched; "via client" projects are not written as rows.
- Dashboard: `getMemberAccessView` per role (owner sees all clients; non-assigner gets undefined; admin target gets the
  note), the action refuses forged ids and empty-diff saves cleanly.

## Open questions

1. Instant save per change instead of a Save button? The plan uses Save (fewer round trips, one redelivery, and a
   mistaken click is discardable); instant save is simpler to build but slower for the "many clients" case this is for.
2. Should a project row be allowed under a client the person already works for (e.g. to make them lead of one
   project)? The plan says no, as on the Team card; the escape is to set the client to none and assign projects.
3. Do client leads, not only owners and admins, get a limited version of this page for their own clients? Plan: no,
   they keep the Team cards.
