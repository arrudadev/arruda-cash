import { useMutation, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/global/lib/api-client";
import { transactionsQueryKey } from "../lib/transactions";

export function useKeepTransaction() {
  return useReview((id) => apiRequest(`/api/transactions/${id}/keep`, { method: "POST" }));
}

export function useRemoveTransaction() {
  return useReview((id) => apiRequest(`/api/transactions/${id}`, { method: "DELETE" }));
}

function useReview(mutationFn: (id: string) => Promise<void>) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn,
    // Also after a failure, because the transaction may have left the review in the meantime.
    onSettled: () => queryClient.invalidateQueries({ queryKey: transactionsQueryKey }),
  });
}
