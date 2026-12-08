// One messages file per namespace: messages/<locale>/<namespace>.json, whose content is read as `useTranslations("<namespace>")`.
// A new namespace is added here and as a file in every language folder (a test checks the folders match).

export const NAMESPACES = [
  "common",
  "nav",
  "settings",
  "timer",
  "auth",
  "members",
  "dashboard",
  "entries",
  "reports",
  "clients",
  "projects",
  "validation",
  "actions",
  "errors",
] as const;
