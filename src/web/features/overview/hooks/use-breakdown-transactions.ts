import { useInfiniteQuery } from "@tanstack/react-query";
import {
  type TransactionResults,
  type TransactionSearch,
  transactionsQueryKey,
} from "@/features/transactions/lib/transactions";
import { apiRequest } from "@/global/lib/api-client";

type BreakdownSearch = Pick<TransactionSearch, "month" | "accountId" | "category" | "type">;

// The biggest the API takes.
const pageSize = 100;

export function useBreakdownTransactions(
  search: BreakdownSearch | undefined,
  { paused }: { paused: boolean },
) {
  return useInfiniteQuery({
    // Under the key of the transactions, so that a change in one loads it again.
    queryKey: [...transactionsQueryKey, "breakdown", search],
    queryFn: ({ pageParam, signal }) =>
      apiRequest<TransactionResults>("/api/transactions/search", {
        method: "POST",
        body: { ...search, view: "all", page: pageParam, pageSize },
        signal,
      }),
    initialPageParam: 1,
    getNextPageParam: ({ total }, pages) =>
      pages.length * pageSize < total ? pages.length + 1 : undefined,
    enabled: !!search && !paused,
  });
}
