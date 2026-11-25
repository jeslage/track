import { relations, sql } from "drizzle-orm";
import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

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

export const meta = sqliteTable("meta", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
});

export const clients = sqliteTable("clients", {
  id: id(),
  name: text("name").notNull().unique(),
  code: text("code"),
  color: text("color"),
  notes: text("notes"),
  ...stamps,
});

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
  },
  (t) => [index("projects_slug_idx").on(t.slug), uniqueIndex("projects_client_number").on(t.clientId, t.number)],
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
    ...stamps,
  },
  (t) => [
    index("entries_started_idx").on(t.startedAt),
    // At most one running entry.
    uniqueIndex("entries_one_running").on(sql`(1)`).where(sql`${t.endedAt} IS NULL AND ${t.deletedAt} IS NULL`),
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
