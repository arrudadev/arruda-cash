import { queryOptions, useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/global/lib/api-client";
import { type AccountsOverview, accountsQueryKey } from "../lib/accounts";

export const accountsQuery = queryOptions({
  queryKey: accountsQueryKey,
  queryFn: ({ signal }) => apiRequest<AccountsOverview>("/api/accounts", { signal }),
});

export function useAccounts() {
  return useQuery(accountsQuery);
}
