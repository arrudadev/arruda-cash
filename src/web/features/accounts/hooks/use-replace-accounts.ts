import { useQueryClient } from "@tanstack/react-query";
import { type AccountsOverview, accountsQueryKey } from "../lib/accounts";

export function useReplaceAccounts() {
  const queryClient = useQueryClient();

  return async (overview: AccountsOverview) => {
    // A list being loaded may be older than this one.
    await queryClient.cancelQueries({ queryKey: accountsQueryKey });
    // Signing out drops the cache, and a late answer must not bring the data back.
    queryClient.setQueryData<AccountsOverview>(accountsQueryKey, (current) => current && overview);
  };
}
