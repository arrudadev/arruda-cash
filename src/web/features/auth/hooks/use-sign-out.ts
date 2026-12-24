import { useMutation, useQueryClient } from "@tanstack/react-query";
import { clearUserData, sessionQueryKey } from "@/global/lib/query-client";
import { authClient } from "../lib/auth-client";
import { authRequest } from "../lib/auth-request";

export function useSignOut() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async () => {
      await authRequest(() => authClient.signOut());
    },
    onSuccess: () => {
      queryClient.setQueryData(sessionQueryKey, null);
      clearUserData(queryClient);
    },
  });
}
