#!/usr/bin/env bun
// Prints a password-reset link for a member, without mail: for somebody who lost their password on a server that can't
// send mail. Run it where the server runs, with the server's settings (TRACK_DB, BETTER_AUTH_SECRET, BETTER_AUTH_URL):
//   bun packages/server/src/reset-password.ts ann@example.com
// The link works once, for an hour, and using it signs that person out everywhere.
import { createResetLink } from "@track/auth";
import { TrackError } from "@track/core";
import { useAvailableSqlite } from "@track/db/auto";
import { serverModeFromEnv } from "./config";

const email = process.argv[2];
if (!email || email.startsWith("-")) {
  console.error("Usage: bun packages/server/src/reset-password.ts <email>");
  process.exit(2);
}

try {
  const mode = serverModeFromEnv();
  if (mode.mode !== "auth") throw new Error("Set BETTER_AUTH_SECRET and BETTER_AUTH_URL (the server's own settings).");
  await useAvailableSqlite();
  const { url, expiresAt, name } = createResetLink({ email, baseUrl: mode.config.baseUrl });
  console.log(`Reset link for ${name}, valid until ${expiresAt.toLocaleString("en-GB")}:\n`);
  console.log(url);
  console.log("\nIt works once, and using it ends every login of that person. Send it to them privately.");
} catch (e) {
  console.error(e instanceof TrackError || e instanceof Error ? e.message : String(e));
  process.exit(1);
}
