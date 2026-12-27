import { useQuery } from "@tanstack/react-query";
import { api } from "./api";

/** Who and where: the person's zone and language, as the API resolved them. Read once, kept for the session. */
export function useSession() {
  return useQuery({ queryKey: ["session.get"], queryFn: () => api.session.get(), staleTime: Number.POSITIVE_INFINITY });
}
