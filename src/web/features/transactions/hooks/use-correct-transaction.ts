import { useMutation, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/global/lib/api-client";
import { refreshTransactionsCategoriesAndRules } from "../lib/refresh";
import type { Correction } from "../lib/transactions";

export function useCorrectTransaction() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, correction }: { id: string; correction: Correction }) =>
      apiRequest(`/api/transactions/${id}/correction`, { method: "PUT", body: correction }),
    // Also after a failure, because what it points at may have changed in the meantime.
    onSettled: () => refreshTransactionsCategoriesAndRules(queryClient),
  });
}
