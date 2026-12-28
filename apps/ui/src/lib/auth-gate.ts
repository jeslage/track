import { ApiError } from "@track/shared/api-error";
import { isWeb } from "./target";

const OPEN_PAGES = ["/login", "/forgot-password", "/reset-password", "/invite/", "/device"];

/**
 * On the web a 401 means the login is gone (never signed in, signed out elsewhere, device revoked): go to the sign-in page
 * and come back to where the person was. The desktop app has no login. A full navigation, so nothing of the old session
 * stays in memory.
 */
export function handleAuthError(
  error: unknown,
  here: Location = window.location,
  go = (url: string) => window.location.assign(url),
) {
  if (!isWeb || !(error instanceof ApiError) || error.status !== 401) return false;
  if (OPEN_PAGES.some((p) => here.pathname === p || here.pathname.startsWith(p))) return false;
  go(`/login?next=${encodeURIComponent(here.pathname + here.search)}`);
  return true;
}
