import "server-only";
import { useBunSqlite as registerBunSqlite } from "@track/db/bun";

// Register the SQLite driver before any core query runs. Import this first in server files that use @track/core.
registerBunSqlite();
