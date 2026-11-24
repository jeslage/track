import { expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { getDb } from "../src/open";
import { entries, projects } from "../src/schema";

process.env.TRACK_DB = join(mkdtempSync(join(tmpdir(), "track-")), "t.db");

test("creates and migrates the database on first use", () => {
  const db = getDb();
  expect(db.select().from(projects).all()).toEqual([]);
});

test("the database allows only one running entry", () => {
  const db = getDb();
  const p = db.insert(projects).values({ name: "A" }).returning().get();
  const running = { projectId: p.id, startedAt: new Date().toISOString() };
  db.insert(entries).values(running).run();
  expect(() => db.insert(entries).values(running).run()).toThrow();
});
