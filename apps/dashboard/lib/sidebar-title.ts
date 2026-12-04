/** The app's name in the sidebar and the tab title: `TRACK_SIDEBAR_TITLE`, else "track". */
export function sidebarTitle(): string {
  return process.env.TRACK_SIDEBAR_TITLE?.trim() || "track";
}
