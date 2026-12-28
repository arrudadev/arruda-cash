import { useMutation, useQueryClient } from "@tanstack/react-query";
import { refreshTransactionsCategoriesAndRules } from "@/features/transactions/lib/refresh";
import { apiRequest } from "@/global/lib/api-client";
import type { RuleResult } from "../lib/rules";

type RuleForm = { id?: string | undefined; text: string; apply: boolean } & RuleResult;

export function useSaveRule() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, ...body }: RuleForm) =>
      apiRequest(id ? `/api/rules/${id}` : "/api/rules", { method: id ? "PUT" : "POST", body }),
    // Also after a failure, because what it points at may have changed in the meantime.
    onSettled: () => refreshTransactionsCategoriesAndRules(queryClient),
  });
}
