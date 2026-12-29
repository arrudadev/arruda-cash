import { useMutation, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/global/lib/api-client";
import { transactionsQueryKey } from "../lib/transactions";

export function useRenameTransaction() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, description }: { id: string; description: string | null }) =>
      apiRequest(`/api/transactions/${id}/description`, { method: "PUT", body: { description } }),
    // Also after a failure, because the transaction may have left the list in the meantime.
    onSettled: () => queryClient.invalidateQueries({ queryKey: transactionsQueryKey }),
  });
}
