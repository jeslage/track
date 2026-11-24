import { join } from "node:path";

// Read env on every call so tests can point it at a temp dir.
const home = () => process.env.HOME ?? "";

/** The database file: $TRACK_DB, else $XDG_DATA_HOME/track/track.db, else ~/.local/share/track/track.db */
export function dbPath(): string {
  if (process.env.TRACK_DB) return process.env.TRACK_DB;
  const data = process.env.XDG_DATA_HOME || join(home(), ".local", "share");
  return join(data, "track", "track.db");
}
