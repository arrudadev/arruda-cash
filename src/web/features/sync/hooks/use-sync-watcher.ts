import { type QueryClient, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { toast } from "sonner";
import { accountsQuery } from "@/features/accounts/hooks/use-accounts";
import { accountsQueryKey } from "@/features/accounts/lib/accounts";
import { refreshTransactionsCategoriesAndRules } from "@/features/transactions/lib/refresh";
import { describeResult, type SyncStatus, syncQueryKey } from "../lib/sync";
import { syncQuery } from "./use-sync";

const interval = 3000;

/** Follows a running synchronization and tells how it ended. Mounted once, or each one would ask and tell. */
export function useSyncWatcher() {
  const queryClient = useQueryClient();
  const { data: status } = useQuery({
    ...syncQuery,
    refetchInterval: ({ state }) => state.data?.state === "running" && interval,
  });
  const wasRunning = useRef(false);

  useEffect(() => {
    if (!status) {
      return;
    }
    const isRunning = status.state === "running";
    if (wasRunning.current && !isRunning) {
      void showResult(queryClient, status);
    }
    wasRunning.current = isRunning;
  }, [status, queryClient]);
}

async function showResult(queryClient: QueryClient, status: SyncStatus) {
  // What was imported may have been categorized by the rules.
  void refreshTransactionsCategoriesAndRules(queryClient);
  // A list being loaded may be older than the end of the synchronization.
  await queryClient.cancelQueries({ queryKey: accountsQueryKey });
  const overview = await queryClient
    .fetchQuery({ ...accountsQuery, staleTime: 0 })
    .catch(() => undefined);

  // Signing out drops the cache, and the name of a bank must not show after it.
  if (!queryClient.getQueryData(syncQueryKey)) {
    return;
  }
  const { failed, title, description } = describeResult(status, overview?.banks ?? []);
  toast[failed ? "error" : "success"](title, { description });
}
