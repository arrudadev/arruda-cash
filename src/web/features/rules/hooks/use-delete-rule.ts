import { useMutation, useQueryClient } from "@tanstack/react-query";
import { refreshTransactionsAndUsage } from "@/features/transactions/lib/refresh";
import { apiRequest } from "@/global/lib/api-client";

export function useDeleteRule() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: string) => apiRequest(`/api/rules/${id}`, { method: "DELETE" }),
    onSettled: () => refreshTransactionsAndUsage(queryClient),
  });
}
