import { relations, sql } from "drizzle-orm";
import { type AnySQLiteColumn, index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

const id = () =>
  text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID());
const stamps = {
  createdAt: text("created_at")
    .notNull()
    .$defaultFn(() => new Date().toISOString()),
  updatedAt: text("updated_at")
    .notNull()
    .$defaultFn(() => new Date().toISOString())
    .$onUpdateFn(() => new Date().toISOString()),
  deletedAt: text("deleted_at"),
};

/**
 * Team sync (see docs/plans/team-sync.md). Both are NULL in a local-only install and on rows the server hasn't seen.
 * `org_id` scopes a row to an organization; `server_seq` is the server's change counter (`sync_seq`) at the row's last
 * write, which pull uses as its cursor.
 */
const syncStamps = {
  orgId: text("org_id"),
  serverSeq: integer("server_seq"),
};

/**
 * A nullable column as a unique-index key where NULL counts as one value (SQLite treats NULLs in a unique index as
 * distinct). Written as CASE, not coalesce(): drizzle-kit splits index expressions at commas and emits broken SQL.
 */
const nullAsEmpty = (column: AnySQLiteColumn) => sql`case when ${column} is null then '' else ${column} end`;

/** The server's change counter: one row, bumped in the same transaction as every write to a synced row. */
export const syncSeq = sqliteTable("sync_seq", {
  id: integer("id").primaryKey(),
  value: integer("value").notNull().default(0),
});

export const meta = sqliteTable("meta", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
});

export const clients = sqliteTable(
  "clients",
  {
    id: id(),
    name: text("name").notNull(),
    code: text("code"),
    color: text("color"),
    notes: text("notes"),
    /** ISO 4217 code (EUR, USD, ...) the client's rates are in; NULL = none set. */
    currency: text("currency"),
    /** Default hourly rate in minor units (cents); NULL = none. Needs a currency. */
    rateCents: integer("rate_cents"),
    /** Free key/value pairs (ticket numbers, links, ...), in the order the person gave them. */
    properties: text("properties", { mode: "json" })
      .$type<{ key: string; value: string }[]>()
      .notNull()
      .default(sql`'[]'`),
    ...stamps,
    ...syncStamps,
  },
  (t) => [
    // Unique per organization; "no organization" (local-only) is one namespace, as it was before.
    uniqueIndex("clients_org_name").on(nullAsEmpty(t.orgId), t.name),
    // A code is used once per organization (live clients only: a deleted one lets go of its code).
    uniqueIndex("clients_org_code")
      .on(nullAsEmpty(t.orgId), t.code)
      .where(sql`${t.code} IS NOT NULL AND ${t.deletedAt} IS NULL`),
    index("clients_server_seq_idx").on(t.serverSeq),
  ],
);

export const projects = sqliteTable(
  "projects",
  {
    id: id(),
    clientId: text("client_id").references(() => clients.id),
    name: text("name").notNull(),
    /** Counts per client (client-less projects share one counter): key = <client code>-<number>, e.g. MA-1. Never reused. */
    number: integer("number").notNull().default(0),
    /** Identity key: git origin slug (owner/repo) when known. */
    slug: text("slug"),
    color: text("color"),
    archived: text("archived"),
    /** Optional time budget in whole minutes; NULL = none. */
    plannedMinutes: integer("planned_minutes"),
    /** Hourly rate in minor units (cents) in the client's currency; overrides the client's rate. NULL = use the client's. */
    rateCents: integer("rate_cents"),
    /** Whether time on this project is billed. Entries inherit it. */
    billable: integer("billable", { mode: "boolean" }).notNull().default(true),
    /** Free key/value pairs (ticket numbers, links, ...), in the order the person gave them. */
    properties: text("properties", { mode: "json" })
      .$type<{ key: string; value: string }[]>()
      .notNull()
      .default(sql`'[]'`),
    /** Free-form notes as Markdown (bold, italic, links, lists); NULL = none. */
    notes: text("notes"),
    ...stamps,
    ...syncStamps,
  },
  (t) => [
    index("projects_slug_idx").on(t.slug),
    uniqueIndex("projects_client_number").on(t.clientId, t.number),
    // Projects without a client count per organization (the index above can't see NULL clients). Number 0 means
    // "not numbered yet" and negative ones are parked during a sync renumbering: neither takes part.
    uniqueIndex("projects_org_internal_number")
      .on(nullAsEmpty(t.orgId), t.number)
      .where(sql`${t.clientId} IS NULL AND ${t.number} > 0`),
    index("projects_server_seq_idx").on(t.serverSeq),
  ],
);

/** A directory (usually a git root) can be linked to several projects. */
export const projectPaths = sqliteTable(
  "project_paths",
  {
    id: id(),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id),
    path: text("path").notNull(),
  },
  (t) => [
    uniqueIndex("project_paths_project_path").on(t.projectId, t.path),
    index("project_paths_path_idx").on(t.path),
  ],
);

export const entries = sqliteTable(
  "entries",
  {
    id: id(),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id),
    description: text("description"),
    startedAt: text("started_at").notNull(),
    /** NULL while the timer is running. */
    endedAt: text("ended_at"),
    branch: text("branch"),
    source: text("source", { enum: ["cli", "manual", "import"] })
      .notNull()
      .default("cli"),
    /** Whose entry it is; NULL for the local user of a local-only install. */
    userId: text("user_id"),
    ...stamps,
    ...syncStamps,
  },
  (t) => [
    index("entries_started_idx").on(t.startedAt),
    // At most one running entry per user; a local-only install (no user) counts as one user.
    uniqueIndex("entries_one_running")
      .on(nullAsEmpty(t.userId))
      .where(sql`${t.endedAt} IS NULL AND ${t.deletedAt} IS NULL`),
    index("entries_server_seq_idx").on(t.serverSeq),
  ],
);

// Accounts (Better Auth, see docs/plans/team-sync.md and the `auth` package). The shape is what
// `bunx --bun auth@latest generate --adapter drizzle --dialect sqlite` writes for the plugins we use (bearer, device
// authorization); regenerate and diff when upgrading better-auth. Every database has these tables, a local-only
// install just never fills them. Times are epoch milliseconds, as Better Auth expects.

export const user = sqliteTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: integer("email_verified", { mode: "boolean" }).default(false).notNull(),
  image: text("image"),
  /** The zone this person's times are shown in (IANA name); null follows their browser. Ours, not Better Auth's. */
  timezone: text("timezone"),
  /** The dashboard color theme this person chose (an id from the dashboard's list); null is the default. Ours. */
  theme: text("theme"),
  /** The dashboard layout this person arranged (JSON, validated by the dashboard); null is the default. Ours. */
  dashboard: text("dashboard"),
  /** The projects this person pinned to their dashboard (JSON list of project ids, validated by the dashboard); null is none. Ours, not synced. */
  pinned: text("pinned"),
  /** The dashboard language this person chose (a code from the dashboard's list); null follows their browser. Ours. */
  locale: text("locale"),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .$onUpdate(() => new Date())
    .notNull(),
});

/** A browser login or a device (the CLI): `userAgent` says which machine, `expiresAt` when it stops working. */
export const session = sqliteTable(
  "session",
  {
    id: text("id").primaryKey(),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    token: text("token").notNull().unique(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" })
      .$onUpdate(() => new Date())
      .notNull(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    activeOrganizationId: text("active_organization_id"),
  },
  (t) => [index("session_userId_idx").on(t.userId)],
);

export const account = sqliteTable(
  "account",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: integer("access_token_expires_at", { mode: "timestamp_ms" }),
    refreshTokenExpiresAt: integer("refresh_token_expires_at", { mode: "timestamp_ms" }),
    scope: text("scope"),
    password: text("password"),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" })
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (t) => [index("account_userId_idx").on(t.userId)],
);

export const verification = sqliteTable(
  "verification",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" })
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (t) => [index("verification_identifier_idx").on(t.identifier)],
);

/** A `track login` waiting for the owner to approve it in the browser. */
export const deviceCode = sqliteTable(
  "device_code",
  {
    id: text("id").primaryKey(),
    deviceCode: text("device_code").notNull(),
    userCode: text("user_code").notNull(),
    userId: text("user_id"),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    status: text("status").notNull(),
    lastPolledAt: integer("last_polled_at", { mode: "timestamp_ms" }),
    pollingInterval: integer("polling_interval"),
    clientId: text("client_id"),
    scope: text("scope"),
  },
  (t) => [
    uniqueIndex("deviceCode_deviceCode_uidx").on(t.deviceCode),
    uniqueIndex("deviceCode_userCode_uidx").on(t.userCode),
  ],
);

/** The organization of a server (one per server for now). Better Auth's organization plugin, without teams. */
export const organization = sqliteTable("organization", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  logo: text("logo"),
  /** The zone team reports and exports cut days and months in (IANA name). Ours, not Better Auth's. */
  timezone: text("timezone"),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  metadata: text("metadata"),
});

/** A person's place in an organization, with an organization-wide role (owner, admin, member). */
export const member = sqliteTable(
  "member",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    role: text("role").default("member").notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (t) => [
    index("member_organizationId_idx").on(t.organizationId),
    index("member_userId_idx").on(t.userId),
    uniqueIndex("member_org_user").on(t.organizationId, t.userId),
  ],
);

/** An invitation link: its id is the secret, and it names the email and role the new account gets. */
export const invitation = sqliteTable(
  "invitation",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    email: text("email").notNull(),
    role: text("role"),
    status: text("status").default("pending").notNull(),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).defaultNow().notNull(),
    inviterId: text("inviter_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
  },
  (t) => [index("invitation_organizationId_idx").on(t.organizationId), index("invitation_email_idx").on(t.email)],
);

/**
 * Who works on a project (`member`) or leads it (`lead`). Server-side only: it is not synced, a device learns what it
 * may see from the server. Owners and admins reach every project without a row.
 */
export const projectMembers = sqliteTable(
  "project_members",
  {
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    role: text("role", { enum: ["lead", "member"] })
      .notNull()
      .default("member"),
    createdAt: text("created_at")
      .notNull()
      .$defaultFn(() => new Date().toISOString()),
  },
  (t) => [uniqueIndex("project_members_pk").on(t.projectId, t.userId), index("project_members_user_idx").on(t.userId)],
);

/**
 * Who works for a client (`member`: sees and tracks on all its projects, including future ones) or leads it (`lead`:
 * also creates projects under it, and edits, assigns and reads everyone's entries on all of them). Server-side only,
 * like `project_members`. A person reaches the union of both tables.
 */
export const clientMembers = sqliteTable(
  "client_members",
  {
    clientId: text("client_id")
      .notNull()
      .references(() => clients.id),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    role: text("role", { enum: ["lead", "member"] })
      .notNull()
      .default("member"),
    createdAt: text("created_at")
      .notNull()
      .$defaultFn(() => new Date().toISOString()),
  },
  (t) => [uniqueIndex("client_members_pk").on(t.clientId, t.userId), index("client_members_user_idx").on(t.userId)],
);

export const userRelations = relations(user, ({ many }) => ({ sessions: many(session), accounts: many(account) }));
export const sessionRelations = relations(session, ({ one }) => ({
  user: one(user, { fields: [session.userId], references: [user.id] }),
}));
export const accountRelations = relations(account, ({ one }) => ({
  user: one(user, { fields: [account.userId], references: [user.id] }),
}));

export const clientsRelations = relations(clients, ({ many }) => ({ projects: many(projects) }));
export const projectsRelations = relations(projects, ({ one, many }) => ({
  client: one(clients, { fields: [projects.clientId], references: [clients.id] }),
  paths: many(projectPaths),
  entries: many(entries),
}));
export const entriesRelations = relations(entries, ({ one }) => ({
  project: one(projects, { fields: [entries.projectId], references: [projects.id] }),
}));

export type Client = typeof clients.$inferSelect;
export type Project = typeof projects.$inferSelect;
export type Entry = typeof entries.$inferSelect;
