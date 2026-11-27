// Pure: what to call a login in the list of devices, from the User-Agent it was made with.

export type DeviceKind = "cli" | "browser" | "unknown";

/** The CLI names itself `track/<version> (<machine>)`; browsers send the usual long string. */
export function describeUserAgent(userAgent: string | null | undefined): { name: string; kind: DeviceKind } {
  const ua = (userAgent ?? "").trim();
  if (!ua) return { name: "Unknown device", kind: "unknown" };
  const cli = ua.match(/^track\/([\w.+-]+) \((.+)\)$/);
  if (cli) return { name: `${cli[2]} (track ${cli[1]})`, kind: "cli" };
  const browser = /Edg\//.test(ua)
    ? "Edge"
    : /Firefox\//.test(ua)
      ? "Firefox"
      : /Chrome\//.test(ua)
        ? "Chrome"
        : /Safari\//.test(ua)
          ? "Safari"
          : undefined;
  if (browser) {
    const os = /Windows/.test(ua)
      ? "Windows"
      : /Mac OS X|Macintosh/.test(ua)
        ? "macOS"
        : /Android/.test(ua)
          ? "Android"
          : /iPhone|iPad/.test(ua)
            ? "iOS"
            : /Linux/.test(ua)
              ? "Linux"
              : undefined;
    return { name: os ? `${browser} on ${os}` : browser, kind: "browser" };
  }
  return { name: ua.length > 60 ? `${ua.slice(0, 57)}…` : ua, kind: "unknown" };
}

/** What a person types or pastes for a device code ("abcd-1234 ", "ABCD 1234") → "ABCD1234". */
export const cleanDeviceCode = (text: string) => text.replace(/[^A-Za-z0-9]/g, "").toUpperCase();

/** How many characters a device code has (Better Auth's default). */
export const DEVICE_CODE_LENGTH = 8;
