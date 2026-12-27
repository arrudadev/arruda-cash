import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { accountsQueryKey } from "@/features/accounts/lib/accounts";
import { codeMessage } from "@/features/accounts/lib/error-message";
import { apiRequest } from "@/global/lib/api-client";
import { type SyncStatus, syncQueryKey } from "../lib/sync";

export function useStartSync() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: () => apiRequest<SyncStatus>("/api/sync", { method: "POST" }),
    onSuccess: async (status) => {
      await queryClient.cancelQueries({ queryKey: syncQueryKey });
      if (queryClient.getQueryData(syncQueryKey)) {
        queryClient.setQueryData<SyncStatus>(syncQueryKey, status);
        return;
      }
      // Signing out drops the cache, and a late answer must not bring it back. This only loads what is on screen.
      await queryClient.invalidateQueries({ queryKey: syncQueryKey });
    },
    onError: (error) => {
      toast.error(codeMessage(error) ?? error.message);
    },
    // Starting confirms the choice of accounts.
    onSettled: () => queryClient.invalidateQueries({ queryKey: accountsQueryKey }),
  });
}
