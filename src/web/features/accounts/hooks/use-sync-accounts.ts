import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { apiRequest } from "@/global/lib/api-client";
import { type AccountsOverview, accountsQueryKey } from "../lib/accounts";
import { codeMessage } from "../lib/error-message";
import { useReplaceAccounts } from "./use-replace-accounts";

export function useSyncAccounts() {
  const queryClient = useQueryClient();
  const replaceAccounts = useReplaceAccounts();

  return useMutation({
    mutationFn: () => apiRequest<AccountsOverview>("/api/accounts/sync", { method: "POST" }),
    onSuccess: replaceAccounts,
    onError: (error) => {
      toast.error(codeMessage(error) ?? error.message);
      // The choice of accounts is confirmed even when Pluggy fails.
      return queryClient.invalidateQueries({ queryKey: accountsQueryKey });
    },
  });
}
