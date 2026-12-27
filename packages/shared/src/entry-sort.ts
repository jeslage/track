import { parseSort, type Sort, sortRows } from "./sort";

/** Default order of every entries table: newest first. */
export const ENTRY_DEFAULT_SORT: Sort = { id: "date", dir: "desc" };

/** What the entry tables sort by: every `TimerEntry` has it. */
export type SortableEntry = {
  project: string;
  startedAt: string;
  durationMs: number;
  client: string | null;
  description: string | null;
};

const accessors = {
  project: (e: SortableEntry) => e.project,
  date: (e: SortableEntry) => e.startedAt,
  duration: (e: SortableEntry) => e.durationMs,
  client: (e: SortableEntry) => e.client,
  description: (e: SortableEntry) => e.description,
};

export const ENTRY_SORT_IDS = Object.keys(accessors);

export const parseEntrySort = (raw: { sort?: string; dir?: string }) =>
  parseSort(raw, ENTRY_SORT_IDS, ENTRY_DEFAULT_SORT);

export const sortEntries = <T extends SortableEntry>(entries: T[], sort: Sort): T[] =>
  sortRows(entries, accessors, sort);

/** `{sort, dir}` for pagination links, empty for the default order. */
export const sortKeep = (sort: Sort): Record<string, string> =>
  sort.id === ENTRY_DEFAULT_SORT.id && sort.dir === ENTRY_DEFAULT_SORT.dir ? {} : { sort: sort.id, dir: sort.dir };
