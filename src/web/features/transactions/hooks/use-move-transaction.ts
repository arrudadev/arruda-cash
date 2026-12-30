import { useMutation, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/global/lib/api-client";
import { refreshTransactions } from "../lib/refresh";

export function useMoveTransaction() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, month }: { id: string; month: string | null }) =>
      apiRequest(`/api/transactions/${id}/month`, { method: "PUT", body: { month } }),
    // Also after a failure, because the transaction may have left the list in the meantime.
    onSettled: () => refreshTransactions(queryClient),
  });
}
