import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/global/lib/api-client";
import { type AccountsOverview, accountsQueryKey } from "../lib/accounts";

export function useAccounts() {
  return useQuery({
    queryKey: accountsQueryKey,
    queryFn: ({ signal }) => apiRequest<AccountsOverview>("/api/accounts", { signal }),
  });
}
