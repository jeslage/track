import type { ClientRow, EntryRow, ProjectRow } from "../src";

/** An ISO time `minutes` after 2026-01-01 09:00 UTC, so tests read as a timeline. */
export const at = (minutes: number) => new Date(Date.UTC(2026, 0, 1, 9, minutes)).toISOString();

let n = 0;
const next = () => ++n;

export function entry(over: Partial<EntryRow> = {}): EntryRow {
  return {
    id: `e${next()}`,
    projectId: "p1",
    description: null,
    startedAt: at(0),
    endedAt: at(30),
    branch: null,
    source: "cli",
    userId: "u1",
    orgId: "o1",
    createdAt: at(0),
    updatedAt: at(30),
    deletedAt: null,
    serverSeq: null,
    ...over,
  };
}

/** A running entry (no end). */
export const running = (over: Partial<EntryRow> = {}) => entry({ endedAt: null, updatedAt: at(0), ...over });

export function project(over: Partial<ProjectRow> = {}): ProjectRow {
  return {
    id: `p${next()}`,
    clientId: "c1",
    name: "Site",
    number: 1,
    slug: null,
    color: null,
    archived: null,
    plannedMinutes: null,
    rateCents: null,
    billable: true,
    properties: [],
    notes: null,
    createdAt: at(0),
    updatedAt: at(0),
    deletedAt: null,
    orgId: "o1",
    serverSeq: 1,
    ...over,
  };
}

export function client(over: Partial<ClientRow> = {}): ClientRow {
  return {
    id: `c${next()}`,
    name: "Acme",
    code: "AC",
    color: null,
    notes: null,
    currency: null,
    rateCents: null,
    properties: [],
    createdAt: at(0),
    updatedAt: at(0),
    deletedAt: null,
    orgId: "o1",
    serverSeq: 1,
    ...over,
  };
}
