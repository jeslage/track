/** The desktop app (an Electron window over the local database) or the web (served by the track server, signed in). */
export const isDesktop = typeof window !== "undefined" && window.track !== undefined;
export const isWeb = !isDesktop;
