import { useMutation, useQueryClient } from "@tanstack/react-query";
import { clearUserData, sessionQueryKey } from "@/global/lib/query-client";
import { authClient } from "../lib/auth-client";
import { AuthError } from "../lib/auth-error";

interface Credentials {
  email: string;
  password: string;
}

export function useSignIn() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (credentials: Credentials) => {
      const { error } = await authClient.signIn.email(credentials);
      if (error) {
        throw new AuthError(error);
      }
    },
    onSuccess: () => {
      clearUserData(queryClient);
      return queryClient.invalidateQueries({ queryKey: sessionQueryKey });
    },
  });
}
