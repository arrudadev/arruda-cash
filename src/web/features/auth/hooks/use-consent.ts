import { useMutation } from "@tanstack/react-query";
import { authClient } from "../lib/auth-client";
import { authRequest } from "../lib/auth-request";

/** The client of Better Auth takes the browser back to who asked, once it is answered. */
export function useConsent() {
  return useMutation({
    mutationFn: async (accept: boolean) => {
      await authRequest(() =>
        authClient.$fetch("/oauth2/consent", { method: "POST", body: { accept } }),
      );
    },
  });
}
