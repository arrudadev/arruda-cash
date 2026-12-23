import { useMutation, useQueryClient } from "@tanstack/react-query";
import { clearUserData, sessionQueryKey } from "@/global/lib/query-client";
import { authClient } from "../lib/auth-client";
import { AuthError } from "../lib/auth-error";

export function useSignOut() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async () => {
      const { error } = await authClient.signOut();
      if (error) {
        throw new AuthError(error);
      }
    },
    onSuccess: () => {
      queryClient.setQueryData(sessionQueryKey, null);
      clearUserData(queryClient);
    },
  });
}
