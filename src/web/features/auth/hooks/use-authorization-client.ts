import { useQuery } from "@tanstack/react-query";
import { authClient } from "../lib/auth-client";
import { authRequest } from "../lib/auth-request";

export function useAuthorizationClient(clientId: string) {
  return useQuery({
    queryKey: ["auth", "authorization-client", clientId],
    queryFn: async () => {
      const { data } = await authRequest(() =>
        authClient.$fetch<{ client_name?: string }>("/oauth2/public-client", {
          query: { client_id: clientId },
        }),
      );
      return { name: data?.client_name };
    },
  });
}
