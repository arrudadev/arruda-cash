import type { QueryClient } from "@tanstack/react-query";
import { categoriesQueryKey } from "@/features/categories/lib/categories";
import { transactionsQueryKey } from "./transactions";

/** A correction changes the list and how many transactions each category has. */
export function refreshTransactionsAndCategories(queryClient: QueryClient) {
  return Promise.all(
    [transactionsQueryKey, categoriesQueryKey].map((queryKey) =>
      queryClient.invalidateQueries({ queryKey }),
    ),
  );
}
