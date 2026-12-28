import type { QueryClient } from "@tanstack/react-query";
import { categoriesQueryKey } from "@/features/categories/lib/categories";
import { rulesQueryKey } from "@/features/rules/lib/rules";
import { transactionsQueryKey } from "./transactions";

/** A correction or a rule changes the list and how much each category and rule are used. */
export function refreshTransactionsCategoriesAndRules(queryClient: QueryClient) {
  return Promise.all(
    [transactionsQueryKey, categoriesQueryKey, rulesQueryKey].map((queryKey) =>
      queryClient.invalidateQueries({ queryKey }),
    ),
  );
}
