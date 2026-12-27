import { queryOptions, useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/global/lib/api-client";
import { type SyncStatus, syncQueryKey } from "../lib/sync";

export const syncQuery = queryOptions({
  queryKey: syncQueryKey,
  queryFn: ({ signal }) => apiRequest<SyncStatus>("/api/sync", { signal }),
  // Only `useSyncWatcher` asks again, while it runs.
  staleTime: Number.POSITIVE_INFINITY,
});

export function useSync() {
  return useQuery(syncQuery);
}
