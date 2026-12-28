import { useQuery } from "@tanstack/react-query";

/** What the server says before anyone is signed in (`GET /api/web/config`). */
export type WebConfig = {
  mode: "setup" | "signin";
  needsSetupCode: boolean;
  canReset: boolean;
  /** The name at the top of the sidebar and in the tab title (`TRACK_SIDEBAR_TITLE`, default "track"). */
  title: string;
};

export type InvitationInfo = { email: string; role: "member" | "admin" | "owner" };

const base = () => import.meta.env.VITE_TRACK_URL ?? "";

export const useWebConfig = (enabled = true) =>
  useQuery({
    enabled,
    queryKey: ["web.config"],
    queryFn: async (): Promise<WebConfig> => {
      const response = await fetch(`${base()}/api/web/config`, { credentials: "include" });
      if (!response.ok) throw new Error(`The server answered ${response.status}.`);
      return response.json();
    },
    staleTime: 0,
  });

/** The invitation behind a link: its email and role, or null when the link doesn't work (unknown, used, expired). */
export const useInvitation = (id: string) =>
  useQuery({
    queryKey: ["web.invitation", id],
    queryFn: async (): Promise<InvitationInfo | null> => {
      const response = await fetch(`${base()}/api/web/invitation/${encodeURIComponent(id)}`, {
        credentials: "include",
      });
      if (response.status === 404) return null;
      if (!response.ok) throw new Error(`The server answered ${response.status}.`);
      return response.json();
    },
    staleTime: 0,
  });
