import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { refreshTransactionsAndUsage } from "@/features/transactions/lib/refresh";
import { apiRequest } from "@/global/lib/api-client";

const importStartQueryKey = ["import-start"] as const;
// Apart from the month, so that saving it does not count again for a closing panel.
const previewQueryKey = ["import-start-preview"] as const;

export function useImportStart() {
  return useQuery({
    queryKey: importStartQueryKey,
    queryFn: ({ signal }) => apiRequest<{ month: string | null }>("/api/import-start", { signal }),
  });
}

/** How many transactions choosing the month would delete. */
export function useImportStartPreview(month: string, enabled: boolean) {
  return useQuery({
    queryKey: [...previewQueryKey, month],
    queryFn: ({ signal }) =>
      apiRequest<{ removed: number }>(`/api/import-start/preview?month=${month}`, { signal }),
    enabled,
    // A synchronization or a correction may have changed it since.
    staleTime: 0,
    gcTime: 0,
  });
}

export function useSaveImportStart() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (month: string) =>
      apiRequest<{ removed: number }>("/api/import-start", { method: "PUT", body: { month } }),
    // Also after a failure, because the answer may be what was lost.
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: importStartQueryKey }),
        refreshTransactionsAndUsage(queryClient),
      ]),
  });
}
