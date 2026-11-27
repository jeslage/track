# Dropping the project owner role

**Status: built** on `feat/drop-project-owner`.

Once leads exist for clients and projects, the project owner org role only gated one thing: whether a lead may create
projects. That is now what leading a client means, so the role went.

- Roles are `owner`, `admin`, `member` (`ROLES` in `pure.ts`). The permission `project:create-in-client` is gone;
  `canCreateProject(actor, clientId)` is the org-wide `project:create` or `clientId` in `actor.ledClients`.
- Migration 0009 sets existing `project_owner` members and pending invitations to `member`. Nobody loses a right they
  could use: creating already required leading the client. `asRole` also reads an unknown stored role as `member`.
- The refusal reads "You don't have permission to create projects, except for clients you lead."
- Invite and role pickers offer member and admin; `/me` and the sync protocol are unchanged (`role` is a string).
