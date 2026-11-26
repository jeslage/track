import { expect, test } from "bun:test";
import type { Client, Entry, Project } from "@track/db";
import {
  type ClientRow,
  change,
  checkProtocol,
  type EntryRow,
  entryRow,
  MAX_PUSH_ROWS,
  PROTOCOL_VERSION,
  type ProjectRow,
  pullResponse,
  pushRequest,
  pushResponse,
} from "../src";
import { client, entry, project } from "./helpers";

// The wire rows are the database rows. If a column is added to schema.ts, this stops compiling until the protocol
// (and the sync rules) know about it: a new column must never silently stay out of sync.
type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;
const sameAsDatabase: [Equal<ClientRow, Client>, Equal<ProjectRow, Project>, Equal<EntryRow, Entry>] = [
  true,
  true,
  true,
];

test("wire rows have the shape of the database rows", () => {
  expect(sameAsDatabase).toEqual([true, true, true]);
});

test("a valid entry parses, and what is not an entry does not", () => {
  expect(entryRow.safeParse(entry()).success).toBe(true);
  expect(entryRow.safeParse({ ...entry(), startedAt: "yesterday" }).success).toBe(false);
  expect(entryRow.safeParse({ ...entry(), source: "robot" }).success).toBe(false);
  expect(entryRow.safeParse({ ...entry(), tags: "a,b" }).success).toBe(false);
  expect(entryRow.safeParse({ ...entry(), serverSeq: 1.5 }).success).toBe(false);
  expect(entryRow.safeParse({ ...entry(), id: "" }).success).toBe(false);
});

test("a change is tagged with its table", () => {
  expect(change.safeParse({ table: "entry", row: entry() }).success).toBe(true);
  expect(change.safeParse({ table: "project", row: project() }).success).toBe(true);
  expect(change.safeParse({ table: "client", row: client() }).success).toBe(true);
  expect(change.safeParse({ table: "client", row: project() }).success).toBe(false); // wrong row for the table
  expect(change.safeParse({ table: "meta", row: {} }).success).toBe(false);
});

test("push carries entries only: clients and projects are changed online", () => {
  expect(pushRequest.safeParse({ protocol: PROTOCOL_VERSION, entries: [entry()] }).success).toBe(true);
  expect(pushRequest.safeParse({ protocol: PROTOCOL_VERSION, entries: [] }).success).toBe(true);
  expect(pushRequest.safeParse({ protocol: PROTOCOL_VERSION, entries: [project()] }).success).toBe(false);
  const tooMany = Array.from({ length: MAX_PUSH_ROWS + 1 }, () => entry());
  expect(pushRequest.safeParse({ protocol: PROTOCOL_VERSION, entries: tooMany }).success).toBe(false);
});

test("pull and push responses parse", () => {
  const pulled = { changes: [{ table: "entry", row: entry({ serverSeq: 3 }) }], nextSince: 3, hasMore: false };
  expect(pullResponse.safeParse(pulled).success).toBe(true);
  expect(pullResponse.safeParse({ ...pulled, nextSince: -1 }).success).toBe(false);

  const e = entry({ serverSeq: 4 });
  const results = [
    { status: "accepted", id: e.id, row: e },
    { status: "rewritten", id: e.id, row: e, notes: ["ended_by_newer_timer"] },
    { status: "rejected", id: e.id, reason: "missing_parent" },
  ];
  expect(pushResponse.safeParse({ results }).success).toBe(true);
  expect(pushResponse.safeParse({ results: [{ status: "rejected", id: e.id }] }).success).toBe(false); // needs a reason
  expect(pushResponse.safeParse({ results: [{ status: "rejected", id: e.id, reason: "because" }] }).success).toBe(
    false,
  );
  expect(pushResponse.safeParse({ results: [{ status: "accepted", id: e.id }] }).success).toBe(false); // needs the row
});

test("protocol versions: equal is fine, otherwise the older side is told to update", () => {
  expect(checkProtocol(1, 1)).toBe("ok");
  expect(checkProtocol(1, 2)).toBe("client_too_old");
  expect(checkProtocol(3, 2)).toBe("server_too_old");
  expect(checkProtocol(PROTOCOL_VERSION)).toBe("ok");
});
