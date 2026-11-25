import type { TimerEntry } from "./data";
import { parseSort, type Sort, sortRows } from "./sort";

/** Default order of every entries table: newest first. */
export const ENTRY_DEFAULT_SORT: Sort = { id: "date", dir: "desc" };

const accessors = {
  project: (e: TimerEntry) => e.project,
  date: (e: TimerEntry) => e.startedAt,
  duration: (e: TimerEntry) => e.durationMs,
  client: (e: TimerEntry) => e.client,
  description: (e: TimerEntry) => e.description,
};

export const ENTRY_SORT_IDS = Object.keys(accessors);

export const parseEntrySort = (raw: { sort?: string; dir?: string }) =>
  parseSort(raw, ENTRY_SORT_IDS, ENTRY_DEFAULT_SORT);

export const sortEntries = (entries: TimerEntry[], sort: Sort) => sortRows(entries, accessors, sort);

/** `{sort, dir}` for pagination links, empty for the default order. */
export const sortKeep = (sort: Sort): Record<string, string> =>
  sort.id === ENTRY_DEFAULT_SORT.id && sort.dir === ENTRY_DEFAULT_SORT.dir ? {} : { sort: sort.id, dir: sort.dir };
