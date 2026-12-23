import { useQuery } from "@tanstack/react-query";
import { sessionQueryKey } from "@/global/lib/query-client";
import { authClient } from "../lib/auth-client";
import { AuthError } from "../lib/auth-error";

export function useSession() {
  return useQuery({
    queryKey: sessionQueryKey,
    queryFn: async () => {
      const { data, error } = await authClient.getSession();
      if (error) {
        throw new AuthError(error);
      }
      return data;
    },
  });
}
