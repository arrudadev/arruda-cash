import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/global/lib/api-client";
import {
  narrowedBy,
  type TransactionResults,
  type TransactionSearch,
  transactionsQueryKey,
} from "../lib/transactions";

export function useTransactions(search: TransactionSearch) {
  return useQuery({
    queryKey: [...transactionsQueryKey, search],
    // A `POST`, so that the text of the search stays out of the address.
    queryFn: async ({ signal }) => {
      const results = await apiRequest<TransactionResults>("/api/transactions/search", {
        method: "POST",
        body: search,
        signal,
      });
      // A list stays on the screen while the next one loads, so what narrowed it goes with it.
      return { ...results, narrowedBy: narrowedBy(search) };
    },
    placeholderData: keepPreviousData,
  });
}
