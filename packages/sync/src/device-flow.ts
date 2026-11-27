/**
 * The CLI's side of "log in through the browser" (the device authorization flow, RFC 8628) against a track server in
 * accounts mode: ask for a code, show it, wait until the owner approved it in the browser, get a token. Only fetch,
 * nothing else, so the CLI doesn't carry an auth library. The server's side is Better Auth (`/api/auth/device/*`).
 */

const CLIENT_ID = "track-cli";
const GRANT = "urn:ietf:params:oauth:grant-type:device_code";

export class DeviceFlowError extends Error {
  constructor(
    message: string,
    /** `denied`/`expired` end the flow; `not_accounts` means the server uses a shared token; `network` couldn't reach it. */
    readonly code: "denied" | "expired" | "not_accounts" | "network" | "failed",
  ) {
    super(message);
    this.name = "DeviceFlowError";
  }
}

/** What to show the person: the code, and where to type it (or a link that has it filled in). */
export type DeviceCode = {
  userCode: string;
  verificationUri: string;
  verificationUriComplete: string;
  expiresInSeconds: number;
};

export type DeviceFlowOptions = {
  url: string;
  /** `track/<version> (<this machine>)`: it becomes the login's name in the owner's list of devices. */
  userAgent: string;
  /** Called once with the code, before waiting. */
  onCode: (code: DeviceCode) => void;
  /** Injected in tests. */
  fetch?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
};

type Json = Record<string, unknown>;

async function post(
  doFetch: typeof fetch,
  url: string,
  userAgent: string,
  body: Json,
  extra: Record<string, string> = {},
) {
  let response: Response;
  try {
    response = await doFetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", "user-agent": userAgent, ...extra },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new DeviceFlowError(`Can't reach ${new URL(url).origin}.`, "network");
  }
  let json: Json = {};
  try {
    json = (await response.json()) as Json;
  } catch {}
  return { status: response.status, json };
}

/** Runs the whole flow and returns the token the CLI keeps. Throws `DeviceFlowError`. */
export async function deviceLogin(options: DeviceFlowOptions): Promise<{ token: string }> {
  const doFetch = options.fetch ?? fetch;
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const base = options.url.replace(/\/+$/, "");

  const first = await post(doFetch, `${base}/api/auth/device/code`, options.userAgent, { client_id: CLIENT_ID });
  if (first.status === 404 || first.status === 405)
    throw new DeviceFlowError("This server doesn't use accounts. Pass its token with --token.", "not_accounts");
  const code = first.json;
  if (first.status !== 200 || typeof code.device_code !== "string" || typeof code.user_code !== "string")
    throw new DeviceFlowError(`${base} didn't start a login. Is that a track server?`, "failed");

  const expiresIn = Number(code.expires_in ?? 600);
  options.onCode({
    userCode: code.user_code,
    verificationUri: String(code.verification_uri ?? `${base}/device`),
    verificationUriComplete: String(code.verification_uri_complete ?? `${base}/device?user_code=${code.user_code}`),
    expiresInSeconds: expiresIn,
  });

  let interval = Math.max(1, Number(code.interval ?? 5));
  let waited = 0;
  while (waited <= expiresIn) {
    await sleep(interval * 1000);
    waited += interval;
    const poll = await post(doFetch, `${base}/api/auth/device/token`, options.userAgent, {
      grant_type: GRANT,
      device_code: code.device_code,
      client_id: CLIENT_ID,
    });
    if (typeof poll.json.access_token === "string") return { token: poll.json.access_token };
    switch (poll.json.error) {
      case "authorization_pending":
        break;
      case "slow_down":
        interval += 5;
        break;
      case "access_denied":
        throw new DeviceFlowError("The login was denied in the browser.", "denied");
      case "expired_token":
        throw new DeviceFlowError("The code expired. Run `track login` again.", "expired");
      default:
        throw new DeviceFlowError(
          `The server refused the login (${String(poll.json.error ?? poll.status)}).`,
          "failed",
        );
    }
  }
  throw new DeviceFlowError("The code expired. Run `track login` again.", "expired");
}

/** Ends this login on the server (best effort: false when it couldn't). The token stops working at once. */
export async function signOut(options: {
  url: string;
  token: string;
  userAgent: string;
  fetch?: typeof fetch;
}): Promise<boolean> {
  try {
    const { status } = await post(
      options.fetch ?? fetch,
      `${options.url.replace(/\/+$/, "")}/api/auth/sign-out`,
      options.userAgent,
      {},
      {
        authorization: `Bearer ${options.token}`,
      },
    );
    return status === 200;
  } catch {
    return false;
  }
}
