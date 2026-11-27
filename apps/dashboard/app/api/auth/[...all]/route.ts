import "@/lib/db";
import { toNextJsHandler } from "better-auth/next-js";
import { accountsEnabled, authMode } from "@/lib/auth-mode";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// Sign-in, sign-up (open once), the device login the CLI uses, sessions: all of Better Auth's endpoints, under
// /api/auth. Only when this dashboard has accounts.
const notEnabled = () =>
  Response.json({ error: "This dashboard has no accounts. Set BETTER_AUTH_SECRET to turn them on." }, { status: 404 });

export const GET = (request: Request) =>
  accountsEnabled() ? toNextJsHandler(authMode().auth).GET(request) : notEnabled();
export const POST = (request: Request) =>
  accountsEnabled() ? toNextJsHandler(authMode().auth).POST(request) : notEnabled();
