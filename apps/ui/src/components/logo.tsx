import type { SVGProps } from "react";

/** The ring from the app icon (apps/menubar/scripts/make-icon.swift, app/icon.svg). Takes the text colour. */
export function Logo(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 100 100" fill="none" aria-hidden="true" {...props}>
      <circle cx="50" cy="50" r="34" stroke="currentColor" strokeWidth="14" />
    </svg>
  );
}
