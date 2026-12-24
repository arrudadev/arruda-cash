import { useQuery } from "@tanstack/react-query";
import { sessionQueryKey } from "@/global/lib/query-client";
import { authClient } from "../lib/auth-client";
import { authRequest } from "../lib/auth-request";

export function useSession() {
  return useQuery({
    queryKey: sessionQueryKey,
    queryFn: async () => {
      const { data } = await authRequest(() => authClient.getSession());
      return data;
    },
  });
}
