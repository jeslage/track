import { type ChildProcess, spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, expect, test } from "vitest";

// The web build, served by the track server (accounts mode), in a plain Chromium window: no bridge, so the page is
// what a browser gets. Skipped without a display on Linux (CI runs it under xvfb).
const headless = process.platform === "linux" && !process.env.DISPLAY;
const electron = (await import("electron")).default as unknown as string;
const root = join(import.meta.dirname, "..", "..", "..");

const freePort = () =>
  new Promise<number>((resolve) => {
    const s = createServer().listen(0, () => {
      const { port } = s.address() as { port: number };
      s.close(() => resolve(port));
    });
  });

let server: ChildProcess | undefined;
afterAll(() => server?.kill());

async function startServer() {
  const port = await freePort();
  const dir = mkdtempSync(join(tmpdir(), "track-web-"));
  server = spawn("bun", [join(root, "packages/server/src/serve.ts")], {
    env: {
      ...process.env,
      TRACK_DB: join(dir, "t.db"),
      BETTER_AUTH_SECRET: "web-spec-secret-web-spec-secret-web-spec",
      BETTER_AUTH_URL: `http://localhost:${port}`,
      PORT: String(port),
      TRACK_WEB_DIR: join(root, "apps/ui/dist-web"),
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("the server did not start")), 20_000);
    server?.stdout?.on("data", (d) => {
      if (String(d).includes("listening")) {
        clearTimeout(timer);
        resolve();
      }
    });
  });
  return `http://localhost:${port}`;
}

type Step = { url?: string; js?: string; wait?: string; settle?: number };
function drive(steps: Step[]) {
  const sandbox = process.platform === "linux" && process.env.CI ? ["--no-sandbox"] : [];
  const child = spawn(electron, [...sandbox, join(import.meta.dirname, "web-driver.cjs")], {
    env: { ...process.env, TRACK_STEPS: JSON.stringify(steps) },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let out = "";
  child.stdout.on("data", (d) => {
    out += d;
  });
  const killer = setTimeout(() => child.kill(), 90_000);
  return new Promise<{ code: number | null; out: string; steps: { text: string; url: string; ok: boolean }[] }>(
    (resolve) =>
      child.on("exit", (code) => {
        clearTimeout(killer);
        const lines = out.split("\n").filter((l) => l.startsWith("step "));
        resolve({ code, out, steps: lines.map((l) => JSON.parse(l.slice(5))) });
      }),
  );
}

const DRIVE = `
  window.__sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  window.__type = (el, value) => {
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
    set.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  };
  window.__fill = async (fields) => {
    for (const [sel, v] of Object.entries(fields)) __type(document.querySelector(sel), v);
    await __sleep(200);
    document.querySelector("form").requestSubmit();
  };
`;
const fill = (fields: Record<string, string>) => `${DRIVE} __fill(${JSON.stringify(fields)})`;
const PASSWORD = "correct horse battery";
const signOut = `(async () => {
  [...document.querySelectorAll("button")].find((b) => b.innerText.includes("ada@example.com")).click();
  await new Promise((r) => setTimeout(r, 500));
  [...document.querySelectorAll("[role=menuitem]")].find((i) => /Sign out/.test(i.innerText)).click();
})()`;

test.skipIf(headless)(
  "web: sign-in gate, first account, sign out and in, and the device page needs a login",
  async () => {
    const base = await startServer();
    const result = await drive([
      // Signed out, any page goes to sign-in and remembers where it was going.
      { url: `${base}/entries?from=2026-12-01`, wait: "Create account" },
      {
        js: fill({ "#login-name": "Ada", "#login-email": "ada@example.com", "#login-password": PASSWORD }),
        wait: "Add entry",
        settle: 1000,
      },
      { js: signOut, wait: "Sign in to see" },
      { js: fill({ "#login-email": "ada@example.com", "#login-password": "wrong password here" }), wait: "Invalid" },
      { js: fill({ "#login-email": "ada@example.com", "#login-password": PASSWORD }), wait: "Customize", settle: 1000 },
      { url: `${base}/device`, wait: "Enter the code" },
    ]);
    expect(result.code, result.out.slice(-1500)).toBe(0);
    const [gate, created, out, bad, back, device] = result.steps;
    expect(gate?.url).toContain("/login?next=%2Fentries%3Ffrom%3D2026-12-01");
    expect(created?.url).toBe(`${base}/entries?from=2026-12-01`); // back where they were going
    expect(created?.text).toContain("Ada");
    expect(out?.url).toBe(`${base}/login`);
    expect(bad?.text).toContain("Invalid email or password");
    expect(back?.url).toBe(`${base}/`);
    expect(device?.url).toBe(`${base}/device`);
  },
  120_000,
);

test.skipIf(headless)(
  "web: the owner invites someone, sees the account, the devices and the organization zone",
  async () => {
    const base = await startServer();
    const result = await drive([
      { url: `${base}/login`, wait: "Create account" },
      {
        js: fill({ "#login-name": "Ada", "#login-email": "ada@example.com", "#login-password": PASSWORD }),
        wait: "Customize",
        settle: 800,
      },
      // Members: invite by address; with no mail the link is shown to copy.
      { url: `${base}/members`, wait: "Create invitation", settle: 500 },
      { js: fill({ "#invite-email": "bo@example.com" }), wait: "Waiting to join", settle: 500 },
      // Account: profile, password (no mail here), details.
      { url: `${base}/settings/account`, wait: "Profile", settle: 500 },
      // Devices: this browser is one of them.
      { url: `${base}/settings/devices`, wait: "This browser", settle: 500 },
      // A project's Team tab (made through the same API the app uses).
      {
        js: `fetch("/api/rpc/projects.create", { method: "POST", credentials: "include", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: "Website", client: "", planned: "", rate: "", billable: true, notes: "", properties: [] }) }).then((r) => r.text())`,
        settle: 300,
      },
      { url: `${base}/projects/INT-1?tab=team`, wait: "Nobody is assigned", settle: 500 },
      // Preferences: the organization zone is for the owner.
      { url: `${base}/settings`, wait: "Organization time zone", settle: 500 },
    ]);
    expect(result.code, result.out.slice(-1500)).toBe(0);
    const [, , members, invited, account, devices, , team, prefs] = result.steps;
    expect(members?.text).toContain("People");
    expect(members?.text).toContain("ada@example.com");
    expect(invited?.text).toContain("bo@example.com");
    expect(invited?.text).toContain("/invite/");
    expect(account?.text).toContain("Organization");
    expect(account?.text).toContain("Owner");
    expect(devices?.text).toContain("Chrome on");
    expect(team?.text).toContain("Team");
    expect(prefs?.text).toContain("Time zone");
  },
  120_000,
);
