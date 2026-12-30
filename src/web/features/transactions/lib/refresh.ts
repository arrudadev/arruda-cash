import type { QueryClient } from "@tanstack/react-query";
import { categoriesQueryKey } from "@/features/categories/lib/categories";
import { commitmentsQueryKey } from "@/features/commitments/lib/commitments";
import { overviewQueryKey } from "@/features/overview/lib/overview";
import { rulesQueryKey } from "@/features/rules/lib/rules";
import { transactionsQueryKey } from "./transactions";

// The card installments of the commitments are transactions too.
const shownFromTransactions = [transactionsQueryKey, commitmentsQueryKey, overviewQueryKey];

export function refreshTransactions(queryClient: QueryClient) {
  return refresh(queryClient, shownFromTransactions);
}

/** A correction or a rule also changes how much each category and rule are used. */
export function refreshTransactionsAndUsage(queryClient: QueryClient) {
  return refresh(queryClient, [...shownFromTransactions, categoriesQueryKey, rulesQueryKey]);
}

/** The panel of a transaction lists the rules, and its save does not wait for them, which may be slow or failing. */
export function refreshAfterCorrection(queryClient: QueryClient) {
  void queryClient.invalidateQueries({ queryKey: rulesQueryKey });
  return refresh(queryClient, [...shownFromTransactions, categoriesQueryKey]);
}

function refresh(queryClient: QueryClient, queryKeys: (readonly string[])[]) {
  return Promise.all(queryKeys.map((queryKey) => queryClient.invalidateQueries({ queryKey })));
}
