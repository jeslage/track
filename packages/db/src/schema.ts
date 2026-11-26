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
    ...stamps,
    ...syncStamps,
  },
  (t) => [
    // Unique per organization; "no organization" (local-only) is one namespace, as it was before.
    uniqueIndex("clients_org_name").on(nullAsEmpty(t.orgId), t.name),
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
    tags: text("tags", { mode: "json" }).$type<string[]>().notNull().default(sql`'[]'`),
    archived: text("archived"),
    /** Optional time budget in whole minutes; NULL = none. */
    plannedMinutes: integer("planned_minutes"),
    ...stamps,
    ...syncStamps,
  },
  (t) => [
    index("projects_slug_idx").on(t.slug),
    uniqueIndex("projects_client_number").on(t.clientId, t.number),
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
    tags: text("tags", { mode: "json" }).$type<string[]>().notNull().default(sql`'[]'`),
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
