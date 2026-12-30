import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  refreshAfterCorrection,
  refreshTransactionsAndUsage,
} from "@/features/transactions/lib/refresh";
import { apiRequest } from "@/global/lib/api-client";
import type { RuleResult } from "../lib/rules";

type RuleForm = {
  id?: string | undefined;
  text: string;
  apply: boolean;
  /** Only for a new rule made from a transaction, which gets its result. */
  transactionId?: string;
} & RuleResult;

export function useSaveRule() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, ...body }: RuleForm) =>
      apiRequest(id ? `/api/rules/${id}` : "/api/rules", { method: id ? "PUT" : "POST", body }),
    // Also after a failure, because what it points at may have changed in the meantime.
    // One made from a transaction is saved by its panel, which does not wait for the rules.
    onSettled: (_data, _error, { transactionId }) =>
      (transactionId ? refreshAfterCorrection : refreshTransactionsAndUsage)(queryClient),
  });
}
