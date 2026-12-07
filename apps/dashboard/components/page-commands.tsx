"use client";

import { useEffect } from "react";
import { type PageContext, useCommandMenu } from "@/components/command-menu";

/**
 * Tells the command menu which project or client page is open, so it can offer "Edit", "Archive" and so on for it.
 * Renders nothing; put one on a page and it unregisters when the page goes away.
 */
export function PageCommands({ page }: { page: PageContext }) {
  const { setPage } = useCommandMenu();
  useEffect(() => {
    setPage(page);
    // Only clear our own entry: a page that replaced us has already registered itself.
    return () => setPage((current) => (current === page ? null : current));
  }, [page, setPage]);
  return null;
}
