"use client";

import { isZone } from "@track/core/pure";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { ZONE_COOKIE } from "@/lib/zone-cookie";

/**
 * Tells the server which zone this browser is in (a cookie), because a server can't know it. Without a chosen zone the
 * dashboard shows times in it. The page refreshes once when the zone it was drawn in differs from the browser's.
 */
export function ZoneCookie({ zone }: { zone: string }) {
  const router = useRouter();
  useEffect(() => {
    const browser = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (!isZone(browser)) return;
    const current = document.cookie.split("; ").find((c) => c.startsWith(`${ZONE_COOKIE}=`));
    if (current?.slice(ZONE_COOKIE.length + 1) === encodeURIComponent(browser)) return;
    // biome-ignore lint/suspicious/noDocumentCookie: a plain cookie the server reads; the Cookie Store API isn't everywhere
    document.cookie = `${ZONE_COOKIE}=${encodeURIComponent(browser)}; path=/; max-age=31536000; samesite=lax`;
    if (browser !== zone) router.refresh();
  }, [zone, router]);
  return null;
}
