import { useMutation } from "@tanstack/react-query";
import { apiRequest } from "@/global/lib/api-client";
import type { AccountsOverview } from "../lib/accounts";
import { useReplaceAccounts } from "./use-replace-accounts";

interface BankForm {
  /** Absent for a new bank. */
  id?: string;
  name: string;
  itemId: string;
  active?: boolean;
}

export function useSaveBank() {
  const replaceAccounts = useReplaceAccounts();

  return useMutation({
    // The connection ID goes in the body, never in the address.
    mutationFn: ({ id, ...body }: BankForm) =>
      apiRequest<AccountsOverview>(id ? `/api/accounts/banks/${id}` : "/api/accounts/banks", {
        method: id ? "PATCH" : "POST",
        body,
      }),
    onSuccess: replaceAccounts,
  });
}
