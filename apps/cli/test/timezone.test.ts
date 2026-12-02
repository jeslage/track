import { beforeAll, expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const dir = mkdtempSync(join(tmpdir(), "track-tz-"));
const base = {
  ...process.env,
  TRACK_DB: join(dir, "t.db"),
  TRACK_CONFIG: join(dir, "server.json"),
  TRACK_MIN_SECONDS: "0",
  TRACK_AUTO_SYNC: "0",
  NO_COLOR: "1",
  TRACK_TZ: "",
};
const entry = join(import.meta.dir, "../src/index.ts");

/** Runs the real CLI against the temp db; `TZ` is the machine's zone, `TRACK_TZ` an override. */
async function track(env: Record<string, string>, ...args: string[]) {
  const p = Bun.spawn(["bun", "run", entry, ...args], {
    env: { ...base, ...env },
    cwd: dir,
    stdout: "pipe",
    stderr: "pipe",
    stdin: "ignore",
  });
  const [out, err, code] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text(), p.exited]);
  return { code, out: out + err };
}

beforeAll(async () => {
  expect((await track({}, "project", "add", "Alpha", "--no-link", "-y")).code).toBe(0);
  // 23:30 on 31 January in New York is 04:30 on 1 February UTC, 05:30 in Berlin.
  const added = await track(
    { TZ: "America/New_York" },
    "add",
    "-p",
    "Alpha",
    "--at",
    "23:30",
    "--date",
    "2026-01-31",
    "--for",
    "30m",
  );
  expect(added.code).toBe(0);
});

test("log shows the entry on the day and time of the machine's zone", async () => {
  const ny = await track({ TZ: "America/New_York" }, "log", "--from", "2026-01-31", "--to", "2026-01-31");
  expect(ny.out).toContain("2026-01-31");
  expect(ny.out).toContain("23:30");
  const berlin = await track({ TZ: "Europe/Berlin" }, "log", "--from", "2026-02-01", "--to", "2026-02-01");
  expect(berlin.out).toContain("2026-02-01");
  expect(berlin.out).toContain("05:30");
  const wrongDay = await track({ TZ: "Europe/Berlin" }, "log", "--from", "2026-01-31", "--to", "2026-01-31");
  expect(wrongDay.out).toContain("No entries");
});

test("TRACK_TZ and `config timezone` override the device, and `system` goes back", async () => {
  const env = { TZ: "Asia/Tokyo" };
  expect((await track(env, "config", "timezone")).out).toContain("timezone: Asia/Tokyo");
  expect((await track({ ...env, TRACK_TZ: "Europe/Berlin" }, "config", "timezone")).out).toContain(
    "Europe/Berlin (set by TRACK_TZ)",
  );
  expect((await track(env, "config", "timezone", "America/New_York")).code).toBe(0);
  expect((await track(env, "config", "timezone")).out).toContain("timezone: America/New_York");
  const log = await track(env, "log", "--from", "2026-01-31", "--to", "2026-01-31");
  expect(log.out).toContain("23:30");
  expect((await track(env, "config", "timezone", "Mars/Olympus")).code).not.toBe(0);
  expect((await track(env, "config", "timezone", "system")).code).toBe(0);
  expect((await track(env, "config", "timezone")).out).toContain("timezone: Asia/Tokyo");
});

test("edit leaves a time alone when the prompt answer is still the clock time shown (also in the repeated DST hour)", async () => {
  const env = { TRACK_TZ: "Europe/Berlin" };
  // 01:30Z on 2026-10-25 is the SECOND 02:30 in Berlin (clocks went back at 01:00Z); 02:30 typed would mean the first.
  const added = await track(env, "add", "30m", "-p", "Alpha", "--at", "2026-10-25T01:30:00Z", "-y");
  expect(added.code).toBe(0);
  const listed = await track(env, "log", "--from", "2026-10-25", "--to", "2026-10-25");
  const id = listed.out.match(/\b[0-9a-f]{7}\b/)?.[0] as string;
  expect(id).toBeTruthy();
  expect(listed.out).toContain("02:30");
  const edited = await track(env, "edit", id, "--start", "02:30", "--description", "same time");
  expect(edited.code).toBe(0);
  expect(edited.out).toContain("description");
  expect(edited.out).not.toContain("startedAt");
});
