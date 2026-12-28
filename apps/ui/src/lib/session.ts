import { useQuery } from "@tanstack/react-query";
import { api } from "./api";

/**
 * Who and where: the person's zone and language, as the API resolved them. Read once, kept for the session.
 * Signed out (the web's sign-in pages) it fails with 401 and stays failed: an errored query with no data would go back to
 * "pending" on every refetch, which blanks the whole app, so it is never refetched on its own.
 */
export function useSession() {
  return useQuery({
    queryKey: ["session.get"],
    queryFn: () => api.session.get(),
    staleTime: Number.POSITIVE_INFINITY,
    retryOnMount: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
}
