import { useMutation, useQueryClient } from "@tanstack/react-query";
import { clearUserData, sessionQueryKey } from "@/global/lib/query-client";
import { authClient } from "../lib/auth-client";
import { authRequest } from "../lib/auth-request";

interface Credentials {
  email: string;
  password: string;
}

export function useSignIn() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (credentials: Credentials) => {
      await authRequest(() => authClient.signIn.email(credentials));
    },
    onSuccess: () => {
      clearUserData(queryClient);
      return queryClient.invalidateQueries({ queryKey: sessionQueryKey });
    },
  });
}
